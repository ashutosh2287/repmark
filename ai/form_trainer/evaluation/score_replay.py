"""Score frozen candidate and tracker outputs against the published counts after inference."""
import argparse
import csv
import json
import math
from pathlib import Path
from statistics import mean

import numpy as np

from ai.starter_smoke import normalized_frame
from ai.train_starter_candidates import form_features


def score(folder, bundle):
    read = lambda p: json.loads(p.read_text(encoding="utf8"))
    ridge = read(bundle)["form"]["ridge"]
    predictions = []
    for clip in read(folder / "pose_replay.json"):
        frames = [{"ms": f["ms"], "joints": normalized_frame(f["points"])} for f in clip["frames"]]
        # The candidate supports push-ups only in its side-view configuration.
        features = np.asarray(form_features(frames, "side"))
        values = (features - ridge["center"]) / ridge["scale"] @ ridge["weights"] + ridge["bias"]
        predictions.append({"clip": clip["clip"], "candidate_count": max(0, math.floor(values[-1]+.5)),
                            "tracker_count": clip["tracker_count"], "frames": len(frames),
                            "tracked_frames": clip["trackedFrames"], "last_frame_ms": frames[-1]["ms"]})
    labels = {row["clip"]: row for row in read(folder / "form/video_labels.json")}
    if len(predictions) != len(labels) or {p["clip"] for p in predictions} != labels.keys():
        raise ValueError("Replay must cover all labeled clips exactly once")
    for row in predictions:
        row["published_primary"] = labels[row["clip"]]["reference_count"]
        row["published_accepted"] = labels[row["clip"]]["accepted_counts"]
    with (folder / "rep_predictions.csv").open("w", newline="", encoding="utf8") as stream:
        writer = csv.DictWriter(stream, ["clip","candidate_count","tracker_count"], extrasaction="ignore")
        writer.writeheader()
        writer.writerows(predictions)
    report = {"scope": "Three real push-up variants, offline Lightning at 15 fps, 384x216. "
              "Default uncalibrated tracker. Side-view configuration for candidate. "
              "Candidate encoder uses at most the first 60 seconds; tracker sees entire clip.",
              "clips": predictions,
              "primary_count_mae": {k: mean(abs(row[k]-row["published_primary"]) for row in predictions)
                                    for k in ("candidate_count", "tracker_count")}}
    (folder / "rep_replay_report.json").write_text(json.dumps(report, indent=2), encoding="utf8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("bundle", type=Path)
    args = parser.parse_args()
    score(args.folder, args.bundle)
