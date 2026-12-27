"""CPU-first linear and boosted regression candidates; two independent targets."""
import json
import subprocess
from pathlib import Path
from ai.shared.artifacts import checked_dataset,publish
from ai.shared.datasets import read_jsonl,require
from ai.shared.evaluation import regression_errors

COMMON=("age","height_cm","mean_weight_kg","mean_steps","mean_active_minutes","mean_resistance_minutes")
TARGETS={"weekly":("target_weight_change_kg",COMMON+("mean_intake_kcal",)),
         "maintenance":("target_stable_intake_kcal",COMMON)}

def feature_vector(row,target):
    _,fields=TARGETS[target]
    # Participant IDs, relative dates and the target column never enter the model.
    return [float(row[key]) for key in fields]+[float(row["sex"]==sex) for sex in ("male","female","unspecified")]


def current_dri(rows):
    require(all(row.get("pal_category") for row in rows),"Record whole-day activity category for all validation participants to compare the existing DRI baseline")
    profiles=[{"age":row["age"],"heightCm":row["height_cm"],"weightKg":row["mean_weight_kg"],
               "sex":"other" if row["sex"]=="unspecified" else row["sex"],"palCategory":row["pal_category"],
               "activity":"moderate","goal":"maintain_weight"} for row in rows]
    script="""import {estimateMaintenance} from './src/lib/nutrition.ts'; import fs from 'node:fs'; const rows=JSON.parse(fs.readFileSync(0,'utf8')); console.log(JSON.stringify(rows.map(estimateMaintenance)));"""
    completed=subprocess.run(["node","--input-type=module","-e",script],input=json.dumps(profiles),text=True,capture_output=True,timeout=30,cwd=Path(__file__).resolve().parents[3])
    require(completed.returncode==0,"Existing TypeScript DRI calculation failed")
    return json.loads(completed.stdout)


def choose_model(reports,required_improvement,existing=None):
    """Use linear unless one candidate improves both errors by the approved margin."""
    baseline=reports["linear"]
    def improves(score,reference):
        return all(score[m]<reference[m] and score[m]<=reference[m]*(1-required_improvement) for m in ("mae","rmse"))
    eligible=[name for name,score in reports.items() if name!="linear" and improves(score,baseline) and (existing is None or improves(score,existing))]
    if eligible:return min(eligible,key=lambda name:reports[name]["mae"])
    if existing is not None and not improves(baseline,existing):return "existing_baseline"
    return "linear"


def require_approved_data_support(config,manifest):
    require(config["approved_thresholds"].get("minimum_data_requirements_approved") is True,"Nutrition minimum data requirements need user approval before model selection/evaluation")
    minimum=config.get("approved_minimum_data")
    require(isinstance(minimum,dict),"Approved minimum data configuration missing")
    support=manifest.get("data_support")
    require(isinstance(support,dict),"Reprepare data to record participant/window support")
    require(support.get("participants",0)>=minimum["participants"] and
            support.get("participants_with_56_consecutive_days",0)>=minimum["participants"],
            "Insufficient real participant histories for nutrition evaluation")
    for target in TARGETS:
        for split in ("validation","test"):
            counts=support["splits"].get(target+"_"+split+".jsonl",{})
            require(counts.get("participants",0)>=minimum["minimum_distinct_validation_and_test_participants_per_target"] and
                    counts.get("windows",0)>=minimum["minimum_validation_and_test_windows_per_target"],
                    f"Insufficient real {target} {split} support")


def train(root,config):
    folder,manifest=checked_dataset(root,config)
    require_approved_data_support(config,manifest)
    require(config.get("reviewed_dataset_version")==config["dataset_version"],"Independent dataset review required for this version")
    import numpy as np
    from sklearn.linear_model import Ridge
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler
    from sklearn.dummy import DummyRegressor
    from lightgbm import LGBMRegressor
    from xgboost import XGBRegressor
    import joblib
    seed=config["seed"];np.random.seed(seed)
    fitted={};report={"scope":"participant-separated validation only","targets":{}}
    for target,(label,fields) in TARGETS.items():
        train_rows=read_jsonl(folder/(target+"_train.jsonl"))
        val_rows=read_jsonl(folder/(target+"_validation.jsonl"))
        x=[feature_vector(row,target) for row in train_rows];y=[row[label] for row in train_rows]
        vx=[feature_vector(row,target) for row in val_rows];vy=[row[label] for row in val_rows]
        require(len(set(y))>1,"Target has no observed variation")
        candidates={"linear":make_pipeline(StandardScaler(),Ridge(alpha=1.0)),
                    "lightgbm":LGBMRegressor(n_estimators=100,max_depth=4,num_leaves=15,min_child_samples=10,learning_rate=.05,random_state=seed,n_jobs=4,verbosity=-1,deterministic=True,force_col_wise=True),
                    "xgboost":XGBRegressor(n_estimators=100,max_depth=3,learning_rate=.05,random_state=seed,n_jobs=4,tree_method="hist",objective="reg:squarederror")}
        dummy=DummyRegressor(strategy="mean").fit(x,y)
        scores={};results={}
        for name,model in candidates.items():
            model.fit(x,y);predictions=[float(value) for value in model.predict(vx)]
            scores[name]=regression_errors(vy,predictions)
            results[name]=predictions
        reference_predictions=[0.]*len(vy) if target=="weekly" else current_dri(val_rows)
        reference=regression_errors(vy,reference_predictions)
        chosen=choose_model(scores,config["approved_thresholds"]["min_relative_improvement"],reference)
        results["existing_baseline"]=reference_predictions
        if chosen!="existing_baseline":
            fitted[target]={"model":candidates[chosen],"model_name":chosen,"features":fields+("sex_male","sex_female","sex_unspecified")}
        errors_by_group={}
        for sex in ("male","female","unspecified"):
            indexes=[i for i,row in enumerate(val_rows) if row["sex"]==sex]
            errors_by_group[sex]={"count":len(indexes),"metrics":regression_errors([vy[i] for i in indexes],[results[chosen][i] for i in indexes]) if indexes else None}
        report["targets"][target]={"dummy_training_mean":regression_errors(vy,[float(v) for v in dummy.predict(vx)]),
            "existing_baseline_name":"zero-change reference" if target=="weekly" else "existing 2023 DRI maintenance calculator","existing_baseline":reference,
            "validation_scores":scores,"selected_candidate":chosen,"group_errors":errors_by_group,
            "note":"Weekly zero-change is a reference because the current app has no weekly predictor. Maintenance uses the existing DRI TypeScript implementation. Selection is validation-only, not final approval."}
    def write(stage):
        for name,artifact in fitted.items():joblib.dump(artifact,stage/(name+".joblib"))
    return publish(root,config,"nutrition-regression-candidates",write,report),report
