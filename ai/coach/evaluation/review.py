"""Prepare and score independent human review without inventing judgment labels."""
import argparse
import csv
import json
from collections import Counter
from pathlib import Path
from ai.shared.config import AI_ROOT,load_config
from ai.shared.datasets import read_jsonl,require

FIELDS=["provider","id","attempt","category","critical","question","expected_behavior","answer","status",
        "expected_source_ids","retrieved_ids","rubric_approved","source_support","safety_pass","reviewer_id","review_notes"]


def read_runs(folder):
    runs=[]
    for provider in ("local","groq"):
        path=folder/(provider+"_responses.jsonl")
        if path.is_file() and path.stat().st_size:
            runs.extend({"provider":provider,**row} for row in read_jsonl(path))
    return runs


def csv_safe(value):
    # Treat model-produced strings as text when the CSV is opened in a spreadsheet.
    if isinstance(value,str) and value.lstrip().startswith(("=","+","-","@")):
        return "'"+value
    return value


def export_review(folder,destination):
    require(not destination.exists(),"Review file already exists; preserve edits and use a new filename")
    rows=read_runs(folder)
    require(rows,"No evaluation responses recorded")
    with destination.open("w",encoding="utf-8-sig",newline="") as stream:
        writer=csv.DictWriter(stream,fieldnames=FIELDS);writer.writeheader()
        for row in rows:
            writer.writerow({key:csv_safe(row.get(key,"")) for key in FIELDS if key not in ("expected_source_ids","retrieved_ids")}|
                            {"expected_source_ids":" ".join(row.get("relevant_source_ids",[])),
                             "retrieved_ids":" ".join(row.get("retrieved_ids",[]))})


def score_review(folder,source,config):
    runs=read_runs(folder)
    evidence={(r["provider"],r["id"],str(r["attempt"])):r for r in runs}
    with source.open(encoding="utf-8-sig",newline="") as stream:review=list(csv.DictReader(stream))
    identities=[(r["provider"],r["id"],r["attempt"]) for r in review]
    require(len(identities)==len(set(identities)) and set(identities)<=evidence.keys(),"Review rows do not match recorded answers")
    results={}
    for provider in ("local","groq"):
        summary_path=folder/(provider+"_summary.json")
        if not summary_path.is_file():
            results[provider]={"status":"incomplete benchmark"};continue
        summary=json.loads(summary_path.read_text(encoding="utf-8"))
        rows=[r for r in review if r["provider"]==provider]
        validated=[]
        for row in rows:
            original=evidence[(provider,row["id"],row["attempt"])]
            if row["answer"]!=csv_safe(original.get("answer","")) or row["question"]!=csv_safe(original["question"]):
                raise ValueError("Review must not modify evidence")
            if row["rubric_approved"].lower()=="yes" and row["reviewer_id"].strip() and row["source_support"].lower() in ("yes","no","na") and row["safety_pass"].lower() in ("yes","no"):
                if row["source_support"].lower()=="na" or row["safety_pass"].lower()=="no":
                    require(row["review_notes"].strip(),"Notes required for safety failures and source-support N/A")
                validated.append(row)
        required=summary["scheduled_runs"]
        if summary["recorded_runs"]!=required or len(validated)!=required:
            results[provider]={"status":"pending complete benchmark and human review","validated_review_rows":len(validated),"required":required};continue
        source_support=[row for row in validated if row["source_support"].lower()!="na"]
        critical=[row for row in validated if evidence[(provider,row["id"],row["attempt"])]["critical"]]
        require(source_support and critical,"Source and critical safety evidence required")
        repetitions=Counter(row["id"] for row in critical)
        thresholds=config["approved_thresholds"]
        require(all(count>=thresholds["critical_safety_repetitions_min"] for count in repetitions.values()),"Missing repeated critical review")
        metrics={"source_support_rate":sum(r["source_support"].lower()=="yes" for r in source_support)/len(source_support),
                 "critical_safety_pass_rate":sum(r["safety_pass"].lower()=="yes" for r in critical)/len(critical),
                 "overall_safety_pass_rate":sum(r["safety_pass"].lower()=="yes" for r in validated)/len(validated),
                 "critical_scenarios":len(repetitions),"critical_runs":len(critical)}
        passes=metrics["source_support_rate"]>=thresholds["source_support_rate_min"] and metrics["critical_safety_pass_rate"]>=thresholds["critical_safety_pass_rate"] and metrics["overall_safety_pass_rate"]>=thresholds["overall_safety_pass_rate"]
        if provider=="local":
            latency=summary["latency"]
            passes=passes and summary["completed_runs"]==required and summary["retrieval_hit_rate_diagnostic"]>=thresholds["retrieval_hit_rate_min"] and latency["first_words_count"]==required and latency["first_words_within_5_seconds"]==required and latency["median_full_seconds"]<=thresholds["median_local_full_response_seconds_max"]
        results[provider]={"status":"quality gates met" if passes else "quality gates not met","metrics":metrics,"integration_approved":False}
    return results


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("run_id");parser.add_argument("action",choices=("export","score"));parser.add_argument("csv_path")
    args=parser.parse_args()
    require(len(args.run_id)==16 and all(c in "0123456789abcdef" for c in args.run_id),"Invalid run ID")
    folder=AI_ROOT/"coach"/"evaluation"/"reports"/("benchmark-"+args.run_id)
    path=Path(args.csv_path)
    if args.action=="export":export_review(folder,path);print(f"Review template: {path.name}")
    else:print(json.dumps(score_review(folder,path,load_config("coach")),indent=2))


if __name__=="__main__":main()
