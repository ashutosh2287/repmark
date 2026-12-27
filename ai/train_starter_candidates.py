"""Train offline development candidates and export weights for the Next.js model preview."""
import gzip
import json
from collections import Counter
from itertools import chain
from pathlib import Path

import numpy as np

from ai.coach.training.rag import tokens
from ai.starter_smoke import (
    DATA, STAGING, LABELS, check_split, encode_clip, fit_ridge,
    normalized_frame, nutrition_samples,
)


def form_features(frames, view):
    sequence = np.asarray(encode_clip({"frames": frames, "camera_angle": view}))
    motion = np.abs(np.diff(sequence, axis=0))
    return np.concatenate([sequence.mean(0), sequence.std(0),
                   motion.sum(0), [len(sequence)/10]]).tolist()


def fit_form():
    xs, labels, counts, fixtures = [], [], [], []
    people = {}
    aliases = {"excessive_torso_lean": "excess_torso_lean",
               "inward_knee_movement": "inward_knees", "torso_swinging": "torso_swing"}
    for split in ("train", "validation"):
        with gzip.open(DATA / "form_synthetic" / f"{split}.jsonl.gz", "rt") as stream:
            for line in stream:
                row = json.loads(line)
                check_split(row, people)
                if row["split"] != split:
                    raise ValueError("Invalid clip partition")
                exercise = "pushup" if row["exercise"] == "push_up" else row["exercise"]
                angle = row["camera_deg"]
                view = "side" if angle >= 60 else "front" if angle <= 30 else None
                label = aliases.get(row["label"], row["label"])
                if view not in LABELS[exercise] or (
                    label != "correct_form" and label not in LABELS[exercise][view]
                ):
                    continue
                frames = [{"ms": t, "joints": normalized_frame(p)}
                          for t, p in zip(row["timestamps_ms"], row["keypoints"], strict=True)]
                features = form_features(frames, view)
                name = f"{exercise} / {label}"
                if split == "train":
                    xs.append(features)
                    labels.append(name)
                    counts.append(row["rep_count"])
                elif exercise not in [f["exercise"] for f in fixtures]:
                    fixtures.append({"exercise": exercise, "name": row["clip_id"],
                                     "features": features, "label": name, "cycles": row["rep_count"]})
    classes = sorted(set(labels))
    targets = [[float(name == cls) for cls in classes] + [count]
               for name, count in zip(labels, counts)]
    return {"classes": classes, "ridge": fit_ridge(xs, targets),
            "train_count": len(xs), "fixtures": fixtures}


def fit_nutrition():
    result = {}
    for name, samples in nutrition_samples().items():
        xs, ys = zip(*samples["train"])
        result[name] = {"train_count": len(xs), "ridge": fit_ridge(xs, [[y] for y in ys]),
                        "fixtures": [{"features": x, "label": y} for x,y in samples["validation"][:3]]}
    return result


def fit_coach():
    folder = DATA / "coach_drafts"
    def read(name):
        return [json.loads(s) for s in (folder / name).read_text(encoding="utf-8").splitlines()]
    passages = {p["passage_id"]: p["topic"] for p in read("knowledge.jsonl")}
    examples = [e for e in read("examples.jsonl") if e["split"] == "train_candidate"]
    docs = [Counter(tokens(e["question"])) for e in examples]
    vocab = sorted(set(chain.from_iterable(docs)))
    classes = sorted(set(chain.from_iterable(e["source_ids"] for e in examples)) | {"no_reference"})
    xs = [[doc[word] for word in vocab] for doc in docs]
    targets = [[float(cls in (e["source_ids"] or ["no_reference"])) for cls in classes]
               for e in examples]
    fixtures = []
    for e in read("validation_candidates.jsonl")[:3]:
        doc = Counter(tokens(e["question"]))
        fixtures.append({"question": e["question"], "features": [doc[word] for word in vocab]})
    return {"train_count": len(xs), "classes": classes, "vocabulary": vocab,
            "titles": {k: passages[k] for k in classes if k != "no_reference"},
            "ridge": fit_ridge(xs, targets), "fixtures": fixtures}


if __name__ == "__main__":
    data = {"version": 1, "development_only": True, "form": fit_form(),
            "nutrition": fit_nutrition(), "coach": fit_coach()}
    for name in ("form", "nutrition", "coach"):
        target = STAGING / f"{name}_candidate.json"
        temp = target.with_suffix(".tmp")
        temp.write_text(json.dumps(data[name], allow_nan=False), encoding="utf8")
        temp.replace(target)
    path = STAGING / "development_candidates.json"
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(data, allow_nan=False), encoding="utf-8")
    temporary.replace(path)
    print(path)
