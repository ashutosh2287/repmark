"""Real-participant held-out evaluation; no scoring when support is insufficient."""
import json
from ai.nutrition.training.train import TARGETS,feature_vector,current_dri,require_approved_data_support
from ai.shared.artifacts import checked_dataset,checked_model
from ai.shared.datasets import read_jsonl,require
from ai.shared.evaluation import regression_errors,improvement_pass


def evaluate(root,config):
    if not config.get("dataset_version"):
        return {"status":"insufficient data","reason":"No real longitudinal dataset","targets":{target:{"status":"insufficient data","metrics":None} for target in TARGETS},"metrics":None}
    folder,manifest=checked_dataset(root,config)
    try:require_approved_data_support(config,manifest)
    except ValueError as error:return {"status":"insufficient data","reason":str(error),"metrics":None}
    if not config.get("model_version"):
        return {"status":"insufficient data","reason":"No fitted model","metrics":None}
    require(config.get("reviewed_dataset_version")==config["dataset_version"],"Dataset review required")
    model_dir,_=checked_model(root,config)
    import joblib
    validation_report=json.loads((model_dir/"validation_report.json").read_text(encoding="utf-8"))
    results={}
    for target,(label,_) in TARGETS.items():
        training=read_jsonl(folder/(target+"_train.jsonl"));validation=read_jsonl(folder/(target+"_validation.jsonl"));test=read_jsonl(folder/(target+"_test.jsonl"))
        seen={r["participant_id"] for r in training+validation}
        require(not seen&{r["participant_id"] for r in test},"Participant leakage in test")
        observed=[r[label] for r in test]
        base=[0.]*len(test) if target=="weekly" else current_dri(test)
        selected=validation_report["targets"][target]["selected_candidate"]
        if selected=="existing_baseline": predicted=base
        else:
            artifact=joblib.load(model_dir/(target+".joblib"))
            require(artifact["model_name"]==selected,"Candidate selection mismatch")
            predicted=[float(value) for value in artifact["model"].predict([feature_vector(r,target) for r in test])]
        candidate=regression_errors(observed,predicted);baseline=regression_errors(observed,base)
        by_group={}
        for sex in ("male","female","unspecified"):
            ids=[i for i,r in enumerate(test) if r["sex"]==sex]
            by_group[sex]={"windows":len(ids),"people":len({test[i]["participant_id"] for i in ids}),
                           "metrics":regression_errors([observed[i] for i in ids],[predicted[i] for i in ids]) if ids else None}
        results[target]={"candidate":candidate,"baseline":baseline,"selected_candidate":selected,"group_errors":by_group,
                         "passed":improvement_pass(candidate,baseline,config["approved_thresholds"]["min_relative_improvement"])}
    return {"status":"passed numerical gates" if all(r["passed"] for r in results.values()) else "failed numerical gates","targets":results,"integration_approved":False}
