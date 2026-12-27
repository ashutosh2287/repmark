"""Held-out evaluation report envelope and atomic local publication."""
import hashlib
import json
import os
import tempfile
from datetime import datetime,timezone
from pathlib import Path
from ai.shared.datasets import canonical_bytes


def evaluation_identity(config, code_paths):
    return {"model_id":config["model_id"],"model_version":config.get("model_version"),"dataset_version":config.get("dataset_version"),
            "approved_thresholds":config.get("approved_thresholds"),"code_sha256":{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in code_paths}}


def write_report(root,config,report):
    envelope={"model":config["model_id"],"dataset_version":config.get("dataset_version"),"model_version":config.get("model_version"),
              "thresholds":config.get("approved_thresholds"),"integration_approved":False,"report":report}
    digest=hashlib.sha256(canonical_bytes([envelope])).hexdigest()[:16]
    folder=root/"evaluation"/"reports";folder.mkdir(parents=True,exist_ok=True)
    path=folder/("heldout-"+digest+".json")
    with tempfile.NamedTemporaryFile(dir=folder,mode="w",encoding="utf-8",delete=False) as temp:
        json.dump(envelope,temp,indent=2,allow_nan=False);temp.write("\n");temporary=Path(temp.name)
    os.replace(temporary,path)
    return path
