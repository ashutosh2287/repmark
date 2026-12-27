"""Separate licensed knowledge, authored evaluation scenarios and coaching drafts."""
from collections import Counter
from ai.shared.datasets import read_jsonl, require, write_version


def normalized(text):
    return " ".join(text.lower().split())


def unique(rows, field):
    values=[normalized(row[field]) for row in rows]
    require(len(values)==len(set(values)), f"Duplicate {field}")
    require(all(values), f"Missing {field}")


def prepare(root, seed):
    knowledge=read_jsonl(root/"raw"/"knowledge.jsonl")
    questions=read_jsonl(root/"raw"/"evaluation_questions.jsonl")
    validation=read_jsonl(root/"raw"/"validation_questions.jsonl")
    examples=read_jsonl(root/"raw"/"coaching_examples.jsonl")
    for rows in (knowledge,questions,validation,examples):
        unique(rows,"id")
    unique(knowledge,"text");unique(questions,"question");unique(validation,"question");unique(examples,"question")
    ids={row["id"] for row in knowledge}
    for row in knowledge:
        require(all(row.get(k) for k in ("title","text","agency","source_url","accessed_date","license","license_url","provenance","non_endorsement")),"Knowledge provenance incomplete")
        require(row["source_url"].startswith("https://") and row["license_url"].startswith("https://"),"Missing source or license URL")
        require(row.get("source_free") is True,"Free source availability required")
    require(len(questions)>=100,"At least 100 separate evaluation questions required")
    for row in questions+validation:
        require(row.get("split") in ("test","validation") and row.get("category") and row.get("expected_behavior"),"Evaluation rubric missing")
        require(set(row["relevant_source_ids"])<=ids,"Unknown evaluation source ID")
    for row in examples:
        require(row.get("split")=="train_candidate" and row.get("answer") and row.get("review_status") in ("pending_human_review","approved"),"Coaching example missing review status")
        require(set(row["source_ids"])<=ids,"Unknown coaching source ID")
    test_set={normalized(r["question"]) for r in questions}
    validation_set={normalized(r["question"]) for r in validation}
    train_set={normalized(r["question"]) for r in examples}
    require(not (test_set&validation_set or test_set&train_set or validation_set&train_set),"Question leaked across dataset splits")
    reviewed=[r for r in examples if r["review_status"]=="approved"]
    drafts=[r for r in examples if r["review_status"]=="pending_human_review"]
    return write_version(root,{"knowledge.jsonl":knowledge,"evaluation_test.jsonl":questions,"evaluation_validation.jsonl":validation,"coaching_train.jsonl":reviewed,"coaching_drafts.jsonl":drafts},{
        "source":"public source summaries and original authored evaluation/training scenarios",
        "license":"per-passage recorded license; authored examples for AI Gym development",
        "consent_basis":"no user records; authored prompts",
        "synthetic":True,"synthetic_note":"Authored scenarios are benchmark design material, not collected user outcomes or model performance.",
        "seed":seed,"split_version":"fixed-authored-test-v1","sample_count":len(knowledge)+len(questions)+len(validation)+len(examples),
        "category_counts":dict(Counter(row["category"] for row in questions)),
        "approved_training_examples":len(reviewed),"benchmark_review_pending":sum(row["review_status"]!="approved" for row in questions+validation)
    })
