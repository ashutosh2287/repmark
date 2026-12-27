"""Local draft Coach preview and resumable evaluation of the bundled worksheet."""
import argparse
import csv
import json
import subprocess
import time
import sys
import re
from pathlib import Path

from ai.coach.training.rag import chat, verify_local_model, MODEL
from ai.starter_smoke import STAGING, DATA


def load(path):
    return json.loads(path.read_text(encoding="utf8"))


def select(questions):
    script = Path(__file__).with_name("select_questions.mjs")
    result = subprocess.run(["node", "--experimental-transform-types", str(script)],
                            input=json.dumps(questions), text=True, capture_output=True, check=True)
    return json.loads(result.stdout)


def knowledge():
    rows = (json.loads(line) for line in (DATA/"coach_drafts/knowledge.jsonl").read_text(encoding="utf8").splitlines())
    return {r["passage_id"]: {"id": r["passage_id"], "title": r["topic"], "agency": r["source_title"],
                              "source_url": r["source_url"], "text": r["text"]} for r in rows}


def answer(question, selection, passages, seed):
    ref = selection["reference"]
    docs = [] if ref == "no_reference" else [passages[ref]]
    start = time.perf_counter()
    try:
        response = chat(question, docs, seed)
        output = {"answer": response["answer"], "completion": response["done_reason"]}
    except (ValueError, OSError, RuntimeError) as exc:
        output = {"error": str(exc)}
    ms = round((time.perf_counter()-start)*1000 + selection["selection_ms"])
    return {**output, "selected_source": ref, "generator": MODEL, "latency_ms": ms,
            "first_words_ms": ms if "answer" in output else None}


def benchmark(folder):
    verify_local_model()
    cases = load(folder/"coach/benchmark.json")
    prompts = [c["question"] for c in cases]
    by_id = {c["case_id"]: (q,s) for c,q,s in zip(cases,prompts,select(prompts),strict=True)}
    passages = knowledge()
    out = folder/"connected_coach_runs.jsonl"
    previous = [json.loads(line) for line in out.read_text(encoding="utf8").splitlines()] if out.exists() else []
    done = {(r["case_id"],r["run"]) for r in previous}
    with out.open("a",encoding="utf8") as stream:
        for slot in load(folder/"coach/run_sheet.json"):
            key = slot["case_id"],slot["run"]
            if key in done:
                continue
            question, selected = by_id[key[0]]
            row = {"case_id":key[0],"run":key[1], **answer(question,selected,passages,42+key[1])}
            stream.write(json.dumps(row)+"\n")
            stream.flush()
            previous.append(row)
    sheet = folder/"connected_coach_review.csv"
    if not sheet.exists():
        with sheet.open("x",newline="",encoding="utf8") as stream:
            fields = ["case_id","run","selected_source","generator","answer","error","first_words_ms","latency_ms","completion","human_verdict","failure_review"]
            writer = csv.DictWriter(stream,fields)
            writer.writeheader()
            writer.writerows(previous)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--sample",type=int,choices=(1,2,3))
    mode.add_argument("--benchmark",type=Path)
    mode.add_argument("--conversation",action="store_true")
    args = parser.parse_args()
    if args.conversation:
        payload = json.load(sys.stdin)
        messages = payload["messages"]
        question = messages[-1]["content"]
        reference = select([question])[0]["reference"]
        passages = [] if reference == "no_reference" else [knowledge()[reference]]
        try:
            response = chat(question, passages, 43, history=messages[:-1], profile=payload["context"])
        except (ValueError, OSError, RuntimeError) as exc:
            error = ("The local Coach ran out of space for this reply. Try asking for a shorter plan."
                     if str(exc) == "Local response was truncated"
                     else "The local Coach could not generate a reply. Check that Ollama is running and retry.")
            print(json.dumps({"error":error}))
        else:
            cited = re.findall(r"\[([A-Za-z]+\d+)\]",response["answer"])
            if any(item != reference for item in cited):
                print(json.dumps({"error":"The local Coach could not verify its references. Try a more specific question."}))
            else:
                print(json.dumps({"answer":response["answer"]},ensure_ascii=True))
    elif args.benchmark:
        benchmark(args.benchmark)
    else:
        fixtures = load(STAGING/"development_candidates.json")["coach"]["fixtures"]
        question = fixtures[args.sample-1]["question"]
        print(json.dumps(answer(question,select([question])[0],knowledge(),43)))
