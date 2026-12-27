"""Offline development checks for the downloaded AI Gym starter dataset.

Run from the project root with python -m ai.starter_smoke (requires NumPy).
"""
import csv
import gzip
import json
from collections import Counter, defaultdict
from math import hypot
from pathlib import Path
from statistics import mean

import numpy as np

from ai.coach.training.rag import Retriever
from ai.form_trainer.prepare import LABELS
from ai.form_trainer.training.baseline import deviations
from ai.form_trainer.training.train import encode_clip

STAGING = Path(__file__).resolve().parent / "starter_package"
DATA = STAGING / "AI_Gym"
SPLITS = ("train", "validation", "test")


def csv_rows(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def check_split(row, people):
    split = row["split"]
    if (row["origin"] != "synthetic" or split not in SPLITS
            or people.setdefault(row["participant_id"], split) != split):
        raise ValueError("Unexpected origin or participant split")


def normalized_frame(points):
    joints = [[None, None, 0] for _ in range(17)]
    sides = [(points[s], points[h]) for s, h in ((5, 11), (6, 12))
             if min(points[s][2], points[h][2]) >= .35]
    if not sides:
        return joints
    scale = mean(hypot(s[0]-h[0], s[1]-h[1]) for s, h in sides)
    if scale <= 1e-6:
        return joints
    cx, cy = (mean(h[i] for _, h in sides) for i in (0, 1))
    for index, (x, y, score) in enumerate(points[5:], 5):
        if score >= .35:
            dx, dy = (x-cx)/scale, (y-cy)/scale
            if max(abs(dx), abs(dy)) <= 10:
                joints[index] = [dx, dy, score]
    return joints


def form_check():
    counts, eligible, abs_errors = Counter(), Counter(), defaultdict(list)
    people = {}
    aliases = {"excessive_torso_lean": "excess_torso_lean",
               "inward_knee_movement": "inward_knees", "torso_swinging": "torso_swing"}
    for split in SPLITS:
        with gzip.open(DATA / "form_synthetic" / f"{split}.jsonl.gz", "rt") as stream:
            for line in stream:
                row = json.loads(line)
                check_split(row, people)
                if split != row["split"]:
                    raise ValueError("Clip in wrong split")
                counts["clips"] += 1
                counts["input_frames"] += len(row["keypoints"])
                exercise = "pushup" if row["exercise"] == "push_up" else row["exercise"]
                angle = row["camera_deg"]
                view = "side" if angle >= 60 else "front" if angle <= 30 else None
                label = aliases.get(row["label"], row["label"])
                if view not in LABELS[exercise]:
                    counts["unsupported_view"] += 1
                    continue
                if label != "correct_form" and label not in LABELS[exercise][view]:
                    counts["label_outside_view"] += 1
                    continue
                frames = [{"ms": t, "joints": normalized_frame(p)}
                          for t, p in zip(row["timestamps_ms"], row["keypoints"], strict=True)]
                clip = {"exercise": exercise, "camera_angle": view, "frames": frames}
                seq = np.asarray(encode_clip(clip))
                if seq.shape[1] != 70 or not np.isfinite(seq).all():
                    raise ValueError("Invalid encoded features")
                result = deviations(clip)
                eligible[f"{split}/{exercise}/{view}"] += 1
                if split == "test" and label == "correct_form":
                    abs_errors[exercise].append(abs(result["rep_count"] - row["rep_count"]))
    return {"counts": counts, "encoded_and_rule_checked": sum(eligible.values()),
            "eligible_by_split_exercise_view": eligible,
            "simulated_correct_form_test_rep_errors": {
                k: {"clips": len(v), "mean_absolute_error_reps": mean(v)} for k,v in abs_errors.items()}}


def fit_ridge(xs, ys):
    ys = np.asarray(ys)
    center, scale = np.mean(xs, axis=0), np.std(xs, axis=0)
    scale[scale == 0] = 1
    x = (xs-center)/scale
    bias = np.mean(ys, axis=0)
    weights = np.linalg.solve(x.T @ x + np.eye(x.shape[1]), x.T @ (ys-bias))
    return {"center": center.tolist(), "scale": scale.tolist(),
            "bias": bias.tolist(), "weights": weights.tolist()}


def ridge_check(samples):
    model = fit_ridge(*zip(*samples["train"]))
    scores = {}
    for split in SPLITS:
        xs, ys = zip(*samples[split])
        errors = ((np.asarray(xs)-model["center"])/model["scale"] @ model["weights"]
                  + model["bias"] - ys)
        scores[split] = {"windows": len(ys), "mae": float(np.abs(errors).mean()),
                         "rmse": float(np.sqrt(np.mean(errors**2)))}
    return scores


def nutrition_samples():
    groups, people = defaultdict(list), {}
    for row in csv_rows(DATA / "nutrition_synthetic/daily.csv"):
        check_split(row, people)
        groups[row["participant_id"]].append(row)
    outputs = {}
    for length, name in ((14, "weekly_change_kg"), (28, "stable_intake_kcal_per_day")):
        samples = defaultdict(list)
        for pid, rows in groups.items():
            rows.sort(key=lambda r: int(r["relative_day"]))
            days = [int(r["relative_day"]) for r in rows]
            if days != list(range(1, len(days)+1)):
                raise ValueError("Missing or duplicated participant day")
            for start in range(0, len(rows)-length+1, length):
                window = rows[start:start+length]
                def avg(records, key):
                    return mean(float(r[key]) for r in records)
                first = window[:7]
                weight = avg(first, "weight_kg")
                change = avg(window[-7:], "weight_kg") - weight
                features = [float(first[0]["age_years"]), float(first[0]["height_cm"]),
                            float(first[0]["sex_calculation_basis"] == "male"), weight,
                            avg(first, "steps"), avg(first, "exercise_min")]
                if length == 14:
                    features.append(avg(first, "intake_kcal"))
                    target = change
                elif abs(change)/weight <= .005:
                    target = avg(window, "intake_kcal")
                else:
                    continue
                samples[people[pid]].append((features, target))
        outputs[name] = samples
    return outputs


def nutrition_check():
    return {name: ridge_check(rows) for name, rows in nutrition_samples().items()}


def coach_check():
    folder = DATA / "coach_drafts"
    def read_drafts(name):
        return [json.loads(line) for line in (folder / name).read_text(encoding="utf-8").splitlines()]
    passages = read_drafts("knowledge.jsonl")
    examples = read_drafts("examples.jsonl")
    sources = {s["source_id"] for s in csv_rows(folder / "sources.csv")}
    ids = {p["passage_id"] for p in passages}
    if any(p["source_id"] not in sources for p in passages):
        raise ValueError("Unknown passage source")
    search = Retriever([dict(p, id=p["passage_id"], title=p["topic"]) for p in passages])
    families = {}
    no_reference = Counter()
    for example in examples:
        if set(example["source_ids"]) - ids:
            raise ValueError("Unknown example passage reference")
        if not example["source_ids"]:
            no_reference[example["category"]] += 1
            continue
        families.setdefault(example["template_family"], example)
    hits = sum(any(p["id"] in ex["source_ids"] for p in search.search(ex["question"]))
               for ex in families.values())
    return {"linked_passages": len(passages), "linked_examples": len(examples)-sum(no_reference.values()),
            "examples_without_references": no_reference,
            "sources": len(sources), "families_sampled": len(families), "top4_reference_hits": hits,
            "human_review_queue": "AI_Gym/collection/review_log.csv"}


if __name__ == "__main__":
    report = {"scope": "Synthetic and draft development checks only",
              "form": form_check(), "nutrition": nutrition_check(), "coach": coach_check()}
    output = STAGING / "smoke_report.json"
    output.write_text(json.dumps(report, indent=2, allow_nan=False), encoding="utf-8")
    print(output)
