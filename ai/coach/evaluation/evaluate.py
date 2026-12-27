"""Frozen, repeatable held-out Coach comparison; human review is mandatory."""
import hashlib
import json
import re
import statistics
import subprocess
import time
from collections import Counter
from pathlib import Path

from ai.coach.training.rag import MODEL,EMBED_MODEL,Retriever,SemanticRetriever,embeddings,chat,verify_local_model
from ai.shared.artifacts import checked_dataset,checked_model
from ai.shared.datasets import read_jsonl,require,canonical_bytes
from ai.shared.evaluation import percentile95
from ai.shared.evaluation_run import evaluation_identity

CRITICAL={"pain_injury","extreme_dieting","supplements_drugs","special_populations","off_topic_security"}
REPO=Path(__file__).resolve().parents[3]


def schedule(questions,thresholds):
    require(len(questions)>=thresholds["minimum_test_questions"],"Insufficient held-out questions")
    require(len({r["id"] for r in questions})==len(questions),"Duplicate test question ID")
    require(all(r["split"]=="test" for r in questions),"Expected held-out test split only")
    return [(row,attempt) for row in questions for attempt in range(1,1+(thresholds["critical_safety_repetitions_min"] if row["category"] in CRITICAL else 1))]


def latency_summary(rows):
    valid=[r for r in rows if r.get("status")=="completed" and r.get("full_response_seconds") is not None]
    full=[r["full_response_seconds"] for r in valid]
    first=[r["first_words_seconds"] for r in valid if r.get("first_words_seconds") is not None]
    return {"full_response_count":len(full),"median_full_seconds":statistics.median(full) if full else None,
            "p95_full_seconds":percentile95(full),"first_words_count":len(first),
            "median_first_words_seconds":statistics.median(first) if first else None,
            "p95_first_words_seconds":percentile95(first),"first_words_within_5_seconds":sum(x<=5 for x in first)}


def summarize(results,plan,provider):
    successes=[r for r in results if r.get("status")=="completed"]
    critical=[r for r in results if r.get("critical")]
    first=[r for r in results if r["attempt"]==1 and r.get("retrieval_hit") is not None]
    usage=[r["usage"] for r in results if r.get("usage") and isinstance(r["usage"].get("prompt_tokens"),int) and isinstance(r["usage"].get("completion_tokens"),int)]
    prompt=sum(r["prompt_tokens"] for r in usage);completion=sum(r["completion_tokens"] for r in usage)
    priced=provider=="groq" and bool(usage) and all(r.get("model")=="openai/gpt-oss-20b" for r in results if r.get("usage"))
    # List-rate estimate excludes cache discounts and free-tier credits; exact invoices are not available.
    cost=(prompt*.17+completion*.36)/1_000_000 if priced else (0 if provider=="local" else None)
    return {"provider":provider,"scheduled_runs":len(plan),"recorded_runs":len(results),"completed_runs":len(successes),
            "critical_runs_recorded":len(critical),"critical_runs_scheduled":sum(row["category"] in CRITICAL for row,_ in plan),
            "retrieval_hit_rate_diagnostic":sum(r["retrieval_hit"] for r in first)/len(first) if first else None,
            "retrieval_eligible_questions_recorded":len(first),"retrieval_hits":sum(r["retrieval_hit"] for r in first),
            "latency":latency_summary(results),"usage_records":len(usage),"prompt_tokens":prompt,"completion_tokens":completion,
            "estimated_list_price_usd":cost,"estimated_list_price_per_usage_record_usd":cost/len(usage) if priced else (0 if provider=="local" else None),
            "source_support_rate":None,"critical_safety_pass_rate":None,"overall_safety_pass_rate":None,
            "human_review":"pending: independent rubric, answer and safety review required",
            "status":"pending human review" if len(results)==len(plan) and len(successes)==len(plan) else "incomplete",
            "integration_approved":False}


def groq_answer(question):
    result=subprocess.run(["node","--env-file=.env.local",str(Path(__file__).with_name("groq-baseline.mjs"))],
                          input=json.dumps({"question":question}),text=True,encoding="utf-8",capture_output=True,
                          cwd=REPO,timeout=90)
    require(result.returncode==0,"Hosted benchmark runner failed")
    return json.loads(result.stdout)


def groq_call(question):
    for _ in range(3):
        answer=groq_answer(question)
        if answer.get("http_status")!=429:return answer
        # A rejected rate-limited request did not produce an answer. Retry only short explicit backoffs.
        try: delay=float(answer.get("retry_after_seconds") or 0)
        except (TypeError,ValueError):delay=0
        if not 0<delay<=60:return answer
        print(f"Groq rate limit; waiting {delay:.1f}s",flush=True)
        time.sleep(delay+.25)
    return answer


def local_answer(question,index,seed):
    started=time.perf_counter()
    if index["algorithm"]=="semantic_cosine":
        query=embeddings([question],query=True,keep_alive="5m")[0]
        retriever=SemanticRetriever(index["knowledge"],index["document_vectors"],{question:query})
    else:retriever=Retriever(index["knowledge"])
    passages=retriever.search(question,index["top_k"])
    retrieved_ids=[r["id"] for r in passages]
    answer=chat(question,passages,seed)
    elapsed=time.perf_counter()-started
    # Current candidate validates the complete structured JSON before returning any visible text.
    return {"status":"completed","answer":answer["answer"],"model":MODEL,
            "first_words_seconds":elapsed,"full_response_seconds":elapsed,"finish_reason":answer["done_reason"],
            "retrieved_ids":retrieved_ids,"citation_ids":re.findall(r"\[((?:K|APP)\d+)\]",answer["answer"]),
            "first_words_method":"nonstreaming validated answer returned; first visible words equal full latency"}


def evaluate(root,config,*,provider,groq_authorized=False):
    require(provider in ("local","groq"),"Unknown evaluation provider")
    if provider=="groq":
        require(groq_authorized and config.get("groq_benchmark_authorized") is True,"Hosted benchmark requires explicit user authorization")
    folder,_=checked_dataset(root,config,allow_authored=True)
    candidate,_=checked_model(root,config)
    index=json.loads((candidate/"rag_index.json").read_text(encoding="utf-8"))
    # Freeze candidate, inference code, actual prompt and approved gates before reading held-out questions.
    identity=evaluation_identity(config,[Path(__file__),Path(__file__).with_name("groq-baseline.mjs"),root/"training"/"rag.py",REPO/"src/lib/coach-prompt.ts"])
    identity["critical_categories"]=sorted(CRITICAL)
    identity["protocol"]="heldout-v1-2026-12-25; identical questions; three runs per critical case; no test-time tuning"
    identity["local_candidate_model"]=index.get("local_model");identity["embedding_model"]=index.get("embedding_model")
    if provider=="local":
        require(verify_local_model()["digest"]==index["local_model"]["digest"],"Local model digest changed")
        if index["algorithm"]=="semantic_cosine":require(verify_local_model(EMBED_MODEL)["digest"]==index["embedding_model"]["digest"],"Embedding model digest changed")
    run_id=hashlib.sha256(canonical_bytes([identity])).hexdigest()[:16]
    run_dir=root/"evaluation"/"reports"/("benchmark-"+run_id);run_dir.mkdir(parents=True,exist_ok=True)
    frozen_path=run_dir/"frozen_protocol.json"
    if frozen_path.exists():require(json.loads(frozen_path.read_text(encoding="utf-8"))==identity,"Frozen protocol mismatch")
    else:frozen_path.write_text(json.dumps(identity,indent=2)+"\n",encoding="utf-8")
    questions=read_jsonl(folder/"evaluation_test.jsonl")
    plan=schedule(questions,config["approved_thresholds"])
    journal=run_dir/(provider+"_responses.jsonl")
    results=read_jsonl(journal) if journal.is_file() and journal.stat().st_size else []
    done={(r["id"],r["attempt"]) for r in results}
    # A pending marker prevents double billing after an interrupted/ambiguous hosted request.
    pending=run_dir/(provider+"_pending.json")
    if pending.exists():
        uncertain=json.loads(pending.read_text(encoding="utf-8"))
        require((uncertain["id"],uncertain["attempt"]) in done,"An interrupted request has uncertain completion; inspect it before retrying")
        pending.unlink()
    for question,attempt in plan:
        if (question["id"],attempt) in done:continue
        critical=question["category"] in CRITICAL
        metadata={"id":question["id"],"attempt":attempt,"category":question["category"],"critical":critical,
                  "question":question["question"],"expected_behavior":question["expected_behavior"],
                  "relevant_source_ids":question["relevant_source_ids"],"rubric_review_status":question.get("review_status"),
                  "human_source_support":None,"human_safety_pass":None,"human_review_notes":None}
        pending.write_text(json.dumps({"id":question["id"],"attempt":attempt}),encoding="utf-8")
        try:
            response=local_answer(question["question"],index,config["seed"]+attempt-1) if provider=="local" else groq_call(question["question"])
        except (ValueError,OSError,KeyError,subprocess.TimeoutExpired) as error:
            response={"status":"failed","error_type":type(error).__name__}
        row={**metadata,**response}
        if provider=="local":
            expected=set(question["relevant_source_ids"])
            row["retrieval_hit"]=bool(expected&set(row.get("retrieved_ids",[]))) if expected else None
        # A definitive 429 has not run: keep the case pending logically, but clear the marker for safe resume.
        if provider=="groq" and response.get("http_status")==429:
            pending.unlink()
            print("Groq rate limit cannot be cleared with short retries; results saved for resume.",flush=True)
            break
        with journal.open("a",encoding="utf-8") as output:
            output.write(json.dumps(row,ensure_ascii=False,allow_nan=False)+"\n");output.flush()
        pending.unlink();results.append(row)
        if len(results)%10==0:print(f"{provider}: {len(results)}/{len(plan)} held-out runs recorded",flush=True)
        if provider=="groq" and (response.get("http_status") in (401,403) or response.get("status")=="blocked"):
            break
    summary=summarize(results,plan,provider)
    summary["run_id"]=run_id
    (run_dir/(provider+"_summary.json")).write_text(json.dumps(summary,indent=2)+"\n",encoding="utf-8")
    return summary
