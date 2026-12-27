"""Phase 3 integrity checks and immutable development artifact publication."""
from pathlib import Path
import hashlib
import json
import os
import tempfile
import re
from ai.shared.datasets import require, canonical_bytes


def checked_dataset(root: Path, config: dict, *, allow_authored=False):
    version=config.get("dataset_version")
    require(isinstance(version,str) and re.fullmatch(r"v1-[0-9a-f]{16}",version),"No prepared dataset; collect and prepare real records first")
    folder=root/"data"/version
    require((folder/"manifest.json").is_file(),"Dataset manifest missing")
    manifest=json.loads((folder/"manifest.json").read_text(encoding="utf-8"))
    require(manifest["version"]==version,"Dataset version mismatch")
    for name,digest in manifest["files"].items():
        require(Path(name).name==name,"Invalid manifest file")
        require((folder/name).is_file() and hashlib.sha256((folder/name).read_bytes()).hexdigest()==digest,"Dataset checksum mismatch")
    require(allow_authored or manifest.get("synthetic") is False,"Synthetic data cannot train a real model")
    return folder,manifest


def publish(root: Path,config:dict,kind:str,write_files,report:dict):
    """Atomic, versioned candidate output; reported scores are validation-only."""
    target=root/"models";target.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target,prefix=".candidate-") as temporary:
        stage=Path(temporary)/"model";stage.mkdir()
        write_files(stage)
        (stage/"validation_report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n",encoding="utf-8")
        files={path.name:hashlib.sha256(path.read_bytes()).hexdigest() for path in sorted(stage.iterdir()) if path.is_file()}
        config_identity={k:v for k,v in config.items() if k!="model_version"}
        metadata={"kind":kind,"dataset_version":config["dataset_version"],"seed":config["seed"],
                  "config_sha256":hashlib.sha256(canonical_bytes([config_identity])).hexdigest(),"files":files,
                  "evaluation_scope":"development validation only; held-out test untouched","integration_approved":False}
        version="v1-"+hashlib.sha256(canonical_bytes([metadata])).hexdigest()[:16]
        manifest={"version":version,**metadata}
        (stage/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf-8")
        destination=target/version
        if not destination.exists(): os.rename(stage,destination)
        else:
            require(json.loads((destination/"manifest.json").read_text())==manifest and all(hashlib.sha256((destination/name).read_bytes()).hexdigest()==digest for name,digest in files.items()),"Existing model artifact checksum mismatch")
        return manifest


def checked_model(root: Path, config: dict):
    version=config.get("model_version")
    require(isinstance(version,str) and re.fullmatch(r"v1-[0-9a-f]{16}",version),"No fitted or frozen candidate")
    folder=root/"models"/version
    require((folder/"manifest.json").is_file(),"Candidate manifest missing")
    manifest=json.loads((folder/"manifest.json").read_text(encoding="utf-8"))
    require(manifest.get("version")==version and manifest.get("dataset_version")==config.get("dataset_version"),"Candidate/dataset version mismatch")
    for name,digest in manifest["files"].items():
        require(Path(name).name==name,"Invalid artifact name")
        require((folder/name).is_file() and hashlib.sha256((folder/name).read_bytes()).hexdigest()==digest,"Candidate checksum mismatch")
    return folder,manifest
