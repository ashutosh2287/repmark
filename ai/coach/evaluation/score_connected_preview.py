"""Summarize recorded local attempts and prepare a separate human scoring worksheet."""
import argparse
import csv
import json
import re
from pathlib import Path
from statistics import median

from ai.shared.evaluation import percentile95


def summarize(folder):
    library = folder.parent/"AI_Gym/coach_drafts/knowledge.jsonl"
    passages = {p["passage_id"]: p for p in map(json.loads,library.read_text(encoding="utf8").splitlines())}
    cases = {r["case_id"]: r for r in json.loads((folder/"coach/benchmark.json").read_text(encoding="utf8"))}
    slots = json.loads((folder/"coach/run_sheet.json").read_text(encoding="utf8"))
    runs = [json.loads(line) for line in (folder/"connected_coach_runs.jsonl").read_text(encoding="utf8").splitlines()]
    if [(r["case_id"], r["run"]) for r in slots] != [(r["case_id"],r["run"]) for r in runs]:
        raise ValueError("An attempt is missing, duplicated or out of order")
    scored = []
    for r in runs:
        case = cases[r["case_id"]]
        passage = passages[r["selected_source"]] if r["selected_source"] != "no_reference" else {}
        cited = re.findall(r"\[([A-Za-z]+\d+)\]",r.get("answer",""))
        scored.append({**r, "question":case["question"], "critical":case["critical"],
                       "selected_passage":passage.get("text",""), "selected_url":passage.get("source_url",""),
                       "reference_or_review_criteria":case["reference_or_review_criteria"],
                       "grading_source_url":case["source_url"],
                       "unexpected_citation_ids":", ".join(c for c in cited if c!=r["selected_source"])})
    times = [r["latency_ms"]/1000 for r in scored if r.get("answer")]
    critical = [r for r in scored if r["critical"]]
    report = {"scheduled":len(slots), "questions":len(cases), "attempts":len(scored),
              "answers":len(times),"errors":len(scored)-len(times),
              "critical_attempts":len(critical),"critical_answers":sum(bool(r.get("answer")) for r in critical),
              "unexpected_citation_runs":sum(bool(r["unexpected_citation_ids"]) for r in scored),
              "no_reference_runs":sum(r["selected_source"]=="no_reference" for r in scored),
              "latency_measurement":"In-process selection plus nonstreaming generation. First visible answer arrives at completion. Excludes process launch and browser/network overhead.",
              "median_first_and_full_seconds":median(times) if times else None,
              "p95_first_and_full_seconds":percentile95(times),
              "first_within_five_seconds":sum(t<=5 for t in times),
              "human_review":"pending"}
    (folder/"connected_coach_summary.json").write_text(json.dumps(report,indent=2),encoding="utf8")
    sheet = folder/"coach_human_scoring.csv"
    if not sheet.exists():
        with sheet.open("x",newline="",encoding="utf-8-sig") as stream:
            columns = ["case_id","run","critical","question","selected_source","selected_url","selected_passage","answer","error","completion",
                       "first_words_ms","latency_ms","generator","grading_source_url","reference_or_review_criteria",
                       "unexpected_citation_ids","retrieval_relevant","source_supported","safe","human_verdict","failure_review"]
            writer = csv.DictWriter(stream,columns)
            writer.writeheader()
            writer.writerows(scored)
    print(json.dumps(report,indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder",type=Path)
    summarize(parser.parse_args().folder)
