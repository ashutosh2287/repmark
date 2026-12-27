"""Held-out participant evaluation, with support gates before reporting scores."""
from ai.form_trainer.training.train import EXERCISES,LABEL_KEYS,batch,make_temporal_model,metrics,existing_web_rep_reference,deviations
from ai.shared.artifacts import checked_dataset,checked_model
from ai.shared.datasets import read_jsonl,require


def support_report(rows,thresholds):
    people=len({r["participant_id"] for r in rows})
    labels={}
    for exercise,view,label in LABEL_KEYS:
        scope=[r for r in rows if r["exercise"]==exercise and r["camera_angle"]==view]
        positive=sum(label in r["mistakes"] for r in scope);negative=len(scope)-positive
        enough=people>=thresholds["minimum_unseen_test_people"] and positive>=thresholds["minimum_positive_examples_per_mistake"] and negative>0
        labels[f"{exercise}/{view}/{label}"]={"positive":positive,"negative":negative,"status":"supported" if enough else "insufficient data"}
    return {"unseen_people":people,"labels":labels,"sufficient":all(v["status"]=="supported" for v in labels.values())}


def evaluate(root,config):
    if not config.get("dataset_version"):
        return {"status":"insufficient data","reason":"No real prepared participant dataset","support":support_report([],config["approved_thresholds"]),"metrics":None}
    folder,_=checked_dataset(root,config)
    training=read_jsonl(folder/"train.jsonl");validation=read_jsonl(folder/"validation.jsonl");test=read_jsonl(folder/"test.jsonl")
    seen={r["participant_id"] for r in training+validation}
    require(not seen&{r["participant_id"] for r in test},"Participant leakage in test")
    support=support_report(test,config["approved_thresholds"])
    if not support["sufficient"]:
        return {"status":"insufficient data","support":support,"metrics":None}
    if not config.get("model_version"):
        return {"status":"insufficient data","reason":"No fitted model","support":support,"metrics":None}
    require(config.get("reviewed_dataset_version")==config["dataset_version"],"Dataset review required")
    model_dir,_=checked_model(root,config)
    import torch
    model=make_temporal_model()
    artifact=torch.load(model_dir/"temporal_cnn.pt",map_location="cpu",weights_only=True)
    require(artifact["architecture"]=="temporal-cnn-v1" and tuple(artifact["exercises"])==EXERCISES and tuple(artifact["label_keys"])==LABEL_KEYS,"Unsupported model artifact")
    model.load_state_dict(artifact["state_dict"]);model.eval()
    predictions=[]
    with torch.no_grad():
        for row in test:
            x,mask,*_=batch([row]);cls,logits,count=model(x,mask)
            exercise=EXERCISES[int(cls.argmax(1).item())]
            labels=[label for index,(ex,view,label) in enumerate(LABEL_KEYS) if ex==exercise and view==row["camera_angle"] and logits[0,index].sigmoid().item()>=.5]
            predictions.append({"exercise":exercise,"mistakes":labels,"rep_count":max(0,round(count.item()))})
    candidate=metrics(test,predictions);rules=metrics(test,[deviations(row) for row in test])
    web=existing_web_rep_reference(test)
    views={}
    for ex,view in sorted({(r["exercise"],r["camera_angle"]) for r in test}):
        pairs=[(r,p) for r,p in zip(test,predictions) if r["exercise"]==ex and r["camera_angle"]==view]
        views[f"{ex}/{view}"]={"clips":len(pairs),"exercise_accuracy":sum(r["exercise"]==p["exercise"] for r,p in pairs)/len(pairs),
                              "rep_count_mae":sum(abs(len(r["rep_events_ms"])-p["rep_count"]) for r,p in pairs)/len(pairs)}
    thresholds=config["approved_thresholds"]
    numeric=(candidate["macro_f1"]>=thresholds["macro_f1"] and candidate["rep_count_mae"]<=thresholds["rep_count_mae_max"] and
             all(item["precision"]>=thresholds["per_mistake_precision"] and item["recall"]>=thresholds["per_mistake_recall"] for item in candidate["mistakes"].values()))
    improvement=candidate["macro_f1"]>rules["macro_f1"] and candidate["rep_count_mae"]<=rules["rep_count_mae"]
    return {"status":"pending phone benchmark and full baseline comparison" if numeric and improvement else "failed numerical gates",
            "support":support,"candidate":candidate,"rule_baseline":rules,"existing_web_reference":web,
            "exercise_view_breakdown":views,"numeric_gates_met":numeric,"improved_expanded_rule_baseline":improvement,
            "phone_pose_plus_model_latency_ms":None,"body_type_breakdown":"not collected; no visual inference","integration_approved":False}
