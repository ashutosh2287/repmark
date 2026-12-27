"""Compact masked temporal CNN training on independently reviewed real clips."""
import json
import random
import subprocess
from pathlib import Path
from ai.form_trainer.training.baseline import EXERCISES,LABEL_KEYS,deviations
from ai.shared.artifacts import checked_dataset,publish
from ai.shared.datasets import read_jsonl,require


def encode_clip(row):
    # Resample to a 10 Hz time grid using nearest observed frame; gaps are masked.
    frames=row["frames"];end=frames[-1]["ms"];index=0;sequence=[]
    for instant in range(0,min(60000,int(end)+1),100):
        while index+1<len(frames) and abs(frames[index+1]["ms"]-instant)<abs(frames[index]["ms"]-instant):index+=1
        joints=frames[index]["joints"] if abs(frames[index]["ms"]-instant)<=150 else [[None,None,0]]*17
        vector=[]
        for x,y,score in joints:
            vector.extend([x/10,y/10,score,1.] if x is not None and y is not None and score>=.35 else [0.,0.,0.,0.])
        vector.extend([float(row["camera_angle"]=="side"),float(row["camera_angle"]=="front")])
        sequence.append(vector)
    return sequence


def label_targets(row):
    return ([float(label in row["mistakes"]) for _,_,label in LABEL_KEYS],
            [float(exercise==row["exercise"] and view==row["camera_angle"]) for exercise,view,_ in LABEL_KEYS])


def metrics(rows,predictions):
    scores={}
    for exercise,view,label in LABEL_KEYS:
        pairs=[(label in row["mistakes"],label in pred["mistakes"] and pred.get("exercise",row["exercise"])==row["exercise"]) for row,pred in zip(rows,predictions) if row["exercise"]==exercise and row["camera_angle"]==view]
        tp=sum(a and b for a,b in pairs);fp=sum(not a and b for a,b in pairs);fn=sum(a and not b for a,b in pairs)
        precision=tp/max(1,tp+fp);recall=tp/max(1,tp+fn)
        scores[f"{exercise}/{view}/{label}"]={"precision":precision,"recall":recall,"f1":2*precision*recall/(precision+recall) if precision+recall else 0,"positive_support":sum(a for a,_ in pairs),"negative_support":sum(not a for a,_ in pairs)}
    return {"mistakes":scores,"macro_f1":sum(x["f1"] for x in scores.values())/len(scores),
            "rep_count_mae":sum(abs(len(row["rep_events_ms"])-pred["rep_count"]) for row,pred in zip(rows,predictions))/len(rows)}


def existing_web_rep_reference(rows):
    payload=[{"exercise":row["exercise"],"frames":row["frames"]} for row in rows]
    script=Path(__file__).with_name("web_baseline.mjs")
    result=subprocess.run(["node","--experimental-transform-types",str(script)],input=json.dumps(payload),text=True,capture_output=True,timeout=120)
    require(result.returncode==0,"Existing web rep tracking replay failed")
    predictions=json.loads(result.stdout)
    supported=[(row,pred) for row,pred in zip(rows,predictions) if pred["supported"]]
    return {"supported_clips":len(supported),"unsupported_clips":len(rows)-len(supported),
            "rep_count_mae":sum(abs(len(row["rep_events_ms"])-pred["rep_count"]) for row,pred in supported)/len(supported) if supported else None}


def validate_balance(rows):
    for exercise,view,label in LABEL_KEYS:
        applicable=[row for row in rows if row["exercise"]==exercise and row["camera_angle"]==view]
        require(any(label in row["mistakes"] for row in applicable) and any(label not in row["mistakes"] for row in applicable),f"Missing positive/negative reviewed examples for {exercise}/{view}/{label}")


def make_temporal_model():
    from torch import nn
    from torch.nn import functional as F
    class TemporalModel(nn.Module):
        def __init__(self):
            super().__init__()
            self.conv1=nn.Conv1d(70,48,5,padding=2);self.conv2=nn.Conv1d(48,48,5,padding=2)
            self.exercise=nn.Linear(48,3);self.mistake=nn.Linear(48,len(LABEL_KEYS));self.reps=nn.Linear(49,1)
        def forward(self,x,mask):
            z=F.relu(self.conv1(x.transpose(1,2)))*mask.unsqueeze(1)
            z=F.relu(self.conv2(z)).transpose(1,2); pooled=(z*mask.unsqueeze(-1)).sum(1)/mask.sum(1,keepdim=True).clamp_min(1)
            duration=mask.sum(1,keepdim=True)/100
            return self.exercise(pooled),self.mistake(pooled),F.softplus(self.reps(torch.cat([pooled,duration],1))).squeeze(1)
    return TemporalModel()


def batch(rows):
    import torch
    sequences=[encode_clip(row) for row in rows];width=max(map(len,sequences))
    values=torch.zeros((len(rows),width,70));mask=torch.zeros((len(rows),width))
    for i,seq in enumerate(sequences):
        values[i,:len(seq)]=torch.tensor(seq);mask[i,:len(seq)]=1
    targets,in_scope=zip(*(label_targets(row) for row in rows))
    return values,mask,torch.tensor([EXERCISES.index(row["exercise"]) for row in rows]),torch.tensor(targets),torch.tensor(in_scope),torch.tensor([len(row["rep_events_ms"]) for row in rows],dtype=torch.float32)

def train(root,config):
    folder,manifest=checked_dataset(root,config)
    require(config.get("reviewed_dataset_version")==config["dataset_version"],"Independent dataset review required for this version")
    train_rows=read_jsonl(folder/"train.jsonl");validation=read_jsonl(folder/"validation.jsonl")
    validate_balance(train_rows);validate_balance(validation)
    import torch
    from torch import nn
    from torch.nn import functional as F
    torch.manual_seed(config["seed"]);random.seed(config["seed"]);torch.set_num_threads(4)
    torch.use_deterministic_algorithms(True)
    model=make_temporal_model();optimizer=torch.optim.AdamW(model.parameters(),lr=.001)
    for epoch in range(20):
        model.train();order=list(train_rows);random.shuffle(order)
        for offset in range(0,len(order),8):
            x,mask,exercise,labels,scope,reps=batch(order[offset:offset+8])
            cls,logits,count=model(x,mask)
            loss=F.cross_entropy(cls,exercise)+(F.binary_cross_entropy_with_logits(logits,labels,reduction="none")*scope).sum()/scope.sum().clamp_min(1)+F.smooth_l1_loss(count,reps)
            optimizer.zero_grad();loss.backward();optimizer.step()
    model.eval();predictions=[]
    with torch.no_grad():
        for row in validation:
            x,mask,*_=batch([row]);cls,logits,count=model(x,mask)
            predicted_exercise=EXERCISES[int(cls.argmax(1).item())]
            labels=[label for index,(exercise,view,label) in enumerate(LABEL_KEYS) if exercise==predicted_exercise and view==row["camera_angle"] and logits[0,index].sigmoid().item()>=.5]
            predictions.append({"exercise":predicted_exercise,"mistakes":labels,"rep_count":max(0,round(count.item()))})
    report={"scope":"participant-separated validation only","rule_baseline":metrics(validation,[deviations(row) for row in validation]),
            "existing_web_rep_reference":existing_web_rep_reference(validation),"candidate":metrics(validation,predictions),"exercise_accuracy":sum(row["exercise"]==pred["exercise"] for row,pred in zip(validation,predictions))/len(validation),
            "phone_latency_ms":None,"note":"Expanded rule baseline uses known exercise/view; candidate exercise predictions feed mistake head. Existing web rep reference replays the actual TypeScript tracker on normalized clips for squat/push-up only (bicep curl unsupported). Live rep event timing and phone latency require Phase 4."}
    def write(stage):
        torch.save({"state_dict":model.state_dict(),"exercises":EXERCISES,"label_keys":LABEL_KEYS,"architecture":"temporal-cnn-v1"},stage/"temporal_cnn.pt")
    return publish(root,config,"form-temporal-candidate",write,report),report
