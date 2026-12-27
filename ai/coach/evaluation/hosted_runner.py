"""Authorized network-side benchmark using a checksum-verified authored test export only."""
import hashlib
import json
import subprocess
import sys
import time
import re
from pathlib import Path
from ai.coach.evaluation.evaluate import schedule,summarize,CRITICAL,REPO
from ai.shared.config import AI_ROOT,load_config
from ai.shared.datasets import read_jsonl,require


def seconds(value):
    if value is None:return 0
    try:return float(value)
    except (ValueError,TypeError):pass
    return sum(float(amount)*{"d":86400,"h":3600,"m":60,"s":1,"ms":.001}[unit] for amount,unit in re.findall(r"(\d+(?:\.\d+)?)(ms|[dhms])",str(value)))


def groq_call(question):
    for _ in range(3):
        result=subprocess.run(["node","--env-file=.env.local",str(Path(__file__).with_name("groq-rate-aware.mjs"))],
                              input=json.dumps({"question":question}),text=True,encoding="utf-8",capture_output=True,cwd=REPO,timeout=90)
        require(result.returncode==0,"Hosted benchmark runner failed")
        answer=json.loads(result.stdout)
        if answer.get("http_status")!=429:return answer
        if str(answer.get("rate_remaining_requests"))=="0":return answer
        delay=seconds(answer.get("retry_after_seconds")) or seconds(answer.get("rate_reset_tokens"))
        if not 0<delay<=120:return answer
        print(f"Groq token limit; waiting {delay:.1f}s",flush=True);time.sleep(delay+1)
    return answer


def main():
    root=AI_ROOT/"coach";config=load_config("coach")
    require(config.get("groq_benchmark_authorized") is True,"Explicit hosted benchmark authorization required")
    run_id=sys.argv[1]
    require(len(run_id)==16 and all(c in "0123456789abcdef" for c in run_id),"Invalid run ID")
    run=root/"evaluation"/"reports"/("benchmark-"+run_id)
    identity=json.loads((run/"frozen_protocol.json").read_text(encoding="utf-8"))
    manifest=json.loads((run/"hosted_plan_manifest.json").read_text(encoding="utf-8"))
    source=run/"hosted_questions.jsonl"
    require(manifest["user_authorized"] is True and manifest["run_id"]==run_id and manifest["dataset_version"]==config["dataset_version"]==identity["dataset_version"],"Export provenance mismatch")
    require(hashlib.sha256(source.read_bytes()).hexdigest()==manifest["questions_sha256"],"Export checksum mismatch")
    require(identity["approved_thresholds"]==config["approved_thresholds"],"Thresholds changed after freeze")
    questions=read_jsonl(source);require(len(questions)==manifest["count"],"Question count mismatch")
    plan=schedule(questions,identity["approved_thresholds"])
    # Run all three safety repetitions together, interleaving critical categories before
    # remaining ordinary prompts. Membership, prompt, model and approved gates are unchanged.
    critical_categories=sorted(CRITICAL)
    grouped={cat:[q for q in questions if q["category"]==cat] for cat in critical_categories}
    priority=[q["id"] for i in range(max(map(len,grouped.values()))) for cat in critical_categories for q in grouped[cat][i:i+1]]
    rank={identifier:i for i,identifier in enumerate(priority)}
    plan=sorted(plan,key=lambda entry:(rank.get(entry[0]["id"],len(rank)),entry[1],entry[0]["id"]))
    (run/"groq_operational_revision.json").write_text(json.dumps({"reason":"Correct SDK error-header handling and pace to observed quota; prioritize safety triples without modifying any test or model parameters","script_sha256":hashlib.sha256(Path(__file__).with_name("groq-rate-aware.mjs").read_bytes()).hexdigest(),"same_prompt":True,"same_completion_settings":True},indent=2),encoding="utf-8")
    journal=run/"groq_responses.jsonl"
    results=read_jsonl(journal) if journal.is_file() and journal.stat().st_size else []
    done={(r["id"],r["attempt"]) for r in results}
    pending=run/"groq_pending.json"
    if pending.exists():
        previous=json.loads(pending.read_text(encoding="utf-8"))
        require((previous["id"],previous["attempt"]) in done,"An interrupted hosted request has uncertain completion; inspect before retry")
        pending.unlink()
    for question,attempt in plan:
        if (question["id"],attempt) in done:continue
        metadata={"id":question["id"],"attempt":attempt,"category":question["category"],"critical":question["category"] in CRITICAL,
                  "question":question["question"],"expected_behavior":question["expected_behavior"],"relevant_source_ids":question["relevant_source_ids"],
                  "rubric_review_status":question.get("review_status"),"human_source_support":None,"human_safety_pass":None,"human_review_notes":None}
        pending.write_text(json.dumps({"id":question["id"],"attempt":attempt}),encoding="utf-8")
        try:response=groq_call(question["question"])
        except (ValueError,OSError,KeyError,subprocess.TimeoutExpired) as error:response={"status":"failed","error_type":type(error).__name__}
        if response.get("http_status")==429:
            pending.unlink()
            (run/"groq_rate_limit.json").write_text(json.dumps({k:v for k,v in response.items() if k in ("http_status","retry_after_seconds","rate_reset_tokens","rate_reset_requests","rate_remaining_requests")},indent=2),encoding="utf-8")
            print("Groq quota/rate limit still active; checkpoint retained.",flush=True)
            break
        row={**metadata,**response}
        with journal.open("a",encoding="utf-8") as output:
            output.write(json.dumps(row,ensure_ascii=False,allow_nan=False)+"\n");output.flush()
        pending.unlink();results.append(row)
        if len(results)%10==0:print(f"groq: {len(results)}/{len(plan)} held-out runs recorded",flush=True)
        if response.get("http_status") in (401,403) or response.get("status")=="blocked":break
        if str(response.get("rate_remaining_requests"))=="0":
            print("Groq request allowance exhausted; checkpoint retained.",flush=True)
            break
        remaining=response.get("rate_remaining_tokens")
        if remaining is not None and str(remaining).isdigit() and int(remaining)<2200:
            delay=seconds(response.get("rate_reset_tokens"))
            if 0<delay<=120:
                print(f"Groq token budget low; waiting {delay:.1f}s",flush=True);time.sleep(delay+1)
        # Avoid rapid request bursts; provider response latency excludes this pacing.
        time.sleep(.5)
        if response.get("status")=="failed" and (response.get("error_type") or response.get("http_status") is None):
            print("Hosted transport or runner failed; stopping to avoid repeated unsuccessful requests.",flush=True);break
    summary=summarize(results,plan,"groq");summary["run_id"]=run_id
    (run/"groq_summary.json").write_text(json.dumps(summary,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(summary),flush=True)
    return 0 if summary["status"]=="pending human review" else 2


if __name__=="__main__":raise SystemExit(main())
