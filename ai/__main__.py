"""Phase-gated model development commands."""

import argparse

import random

import importlib



from ai.shared.config import AI_ROOT, MODEL_IDS, load_config

from ai.shared.logging import log_status



STAGE_PHASES = {"prepare": 2, "train": 3, "evaluate": 4}





def main(argv: list[str] | None = None) -> int:

    parser = argparse.ArgumentParser(description="AI Gym local model development")

    parser.add_argument("model", choices=(*MODEL_IDS, "status"))

    parser.add_argument("stage", nargs="?", choices=("status", "baseline", *STAGE_PHASES), default="status")

    parser.add_argument("--local-validation", action="store_true", help="Coach only: run installed local Ollama on development validation questions")

    parser.add_argument("--limit", type=int, default=20, help="Maximum local validation prompts (1-20)")

    parser.add_argument("--provider",choices=("local","groq"),default="local")
    parser.add_argument("--groq-authorized",action="store_true")
    args = parser.parse_args(argv)

    if not 1 <= args.limit <= 20: parser.error("Limit must be 1-20")

    if args.stage=="baseline" and args.model!="coach": parser.error("Baseline command is currently available for Coach")
    if args.local_validation and (args.model!="coach" or args.stage not in ("baseline","train")): parser.error("Local validation is only available for Coach baseline or train")

    if args.model == "status" and args.stage != "status":

        parser.error("Select a model for a development stage")

    model_ids = MODEL_IDS if args.model == "status" else (args.model,)

    for model_id in model_ids:

        config = load_config(model_id)

        random.seed(config["seed"])

        if args.stage == "status":

            dataset = config["dataset_version"]

            model = config["model_version"]

            dataset_present = bool(dataset and (AI_ROOT / model_id / "data" / dataset / "manifest.json").is_file())

            model_present = bool(model and (AI_ROOT / model_id / "models" / model / "manifest.json").is_file())

            log_status(model_id, "status", "ready_for_development",

                       f"Feature enabled: {config['feature_enabled']}; dataset manifest present: {dataset_present}; model manifest present: {model_present}; seed: {config['seed']}")

            continue

        if args.stage == "prepare":

            try:

                module = importlib.import_module(f"ai.{model_id}.prepare")

                manifest = module.prepare(AI_ROOT / model_id / "data", config["seed"])

                log_status(model_id, "prepare", "prepared", f"Version {manifest['version']}; counts: {manifest['counts']}")

                # Only the metadata pointer is written; records remain private.

                import json

                config["dataset_version"] = manifest["version"]

                config_path = AI_ROOT / model_id / "config.json"

                if load_config(model_id)["dataset_version"] != manifest["version"]:

                    config_path.write_text(json.dumps(config,indent=2)+"\n",encoding="utf-8")

                continue

            except (ValueError, OSError, TypeError, KeyError) as error:

                log_status(model_id, "prepare", "blocked", str(error))

                return 2

        if args.stage in ("train","baseline"):

            try:

                if args.stage=="train" and not config["approved_thresholds"]:

                    raise ValueError("Evaluation thresholds require user approval before training")

                module=importlib.import_module(f"ai.{model_id}.training.train")

                if model_id=="coach":

                    manifest,report=module.train(AI_ROOT/model_id,config,local_validation=args.local_validation,limit=args.limit)

                else:

                    manifest,report=module.train(AI_ROOT/model_id,config)

                import json

                config["model_version"]=manifest["version"]

                (AI_ROOT/model_id/"config.json").write_text(json.dumps(config,indent=2)+"\n",encoding="utf-8")

                log_status(model_id,args.stage,"candidate_created",f"Version {manifest['version']}; development validation only; integration disabled")

                if model_id=="coach":

                    log_status(model_id,args.stage,"diagnostic",f"Retrieval hits: {report['retrieval']['hits']}/{report['retrieval']['retrieval_eligible']}; generated pairs: {report.get('generation_completed',0)}/{report.get('generation_requested',0)}; human review pending")

                    if args.local_validation and report.get("generation_completed",0)!=report.get("generation_requested",0):

                        return 2

                continue

            except (ValueError,OSError,ImportError,TypeError,KeyError) as error:

                log_status(model_id,args.stage,"blocked",str(error))

                return 2

        if args.stage == "evaluate":
            try:
                from ai.shared.evaluation_run import write_report
                module=importlib.import_module(f"ai.{model_id}.evaluation.evaluate")
                if model_id=="coach":
                    report=module.evaluate(AI_ROOT/model_id,config,provider=args.provider,groq_authorized=args.groq_authorized)
                else:
                    report=module.evaluate(AI_ROOT/model_id,config)
                path=write_report(AI_ROOT/model_id,config,report)
                log_status(model_id,"evaluate",report["status"],f"Saved private evaluation report: {path.name}")
                return 0 if report["status"]=="passed numerical gates" or report["status"]=="pending human review" else 2
            except (ValueError,OSError,ImportError,TypeError,KeyError) as error:
                log_status(model_id,"evaluate","blocked",str(error))
                return 2
        prerequisites = "; ".join(config["dataset_prerequisites"])

        if args.stage != "prepare":

            prerequisites += "; approved evaluation thresholds and versioned validated data"

        if args.stage == "evaluate":

            prerequisites += "; trained model artifact and held-out test data"

        log_status(model_id, args.stage, "blocked",

                   f"Implementation requires Phase {STAGE_PHASES[args.stage]} approval. Missing prerequisites: {prerequisites}.")

        return 2

    return 0





if __name__ == "__main__":

    raise SystemExit(main())

