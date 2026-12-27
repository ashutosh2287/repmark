"""Validate manually annotated MoveNet landmark sequences and split by participant."""
from collections import Counter
import hashlib
from ai.shared.datasets import ID_PATTERN, canonical_bytes, group_split, label_counts, number, read_collection, require, write_version

LABELS = {
    "squat": {"side": {"incomplete_depth","excess_torso_lean"}, "front": {"inward_knees"}},
    "pushup": {"side": {"incomplete_range","sagging_hips","raised_hips"}},
    "bicep_curl": {"side": {"incomplete_range","torso_swing","elbow_drift"}},
}
FIELDS = {"clip_id","participant_id","exercise","camera_angle","consent","adult","model","fps_target","frames","rep_events_ms","mistakes","annotation_reviewed"}

def validate_clip(row):
    require(set(row) == FIELDS, "Unexpected or missing clip fields")
    require(all(isinstance(row[k],str) and ID_PATTERN.fullmatch(row[k]) for k in ("clip_id","participant_id")), "Use random 32-character hexadecimal IDs")
    require(row["consent"] is True and row["adult"] is True and row["annotation_reviewed"] is True, "Adult consent and independent annotation review required")
    exercise, view = row["exercise"], row["camera_angle"]
    require(exercise in LABELS and view in LABELS[exercise], "Exercise or view unsupported")
    require(row["model"] == "movenet-singlepose-lightning-v4" and row["fps_target"] == 10, "Unsupported capture version")
    labels = row["mistakes"]
    require(isinstance(labels,list) and all(isinstance(label,str) for label in labels) and len(labels)==len(set(labels)) and set(labels)<=LABELS[exercise][view], "Mistake labels invalid for camera view")
    frames = row["frames"]
    require(isinstance(frames,list) and 20<=len(frames)<=600, "Capture 20–600 frames")
    last = -1
    visible = 0
    for frame in frames:
        require(isinstance(frame,dict) and set(frame)=={"ms","joints"} and number(frame["ms"],0,60000) and frame["ms"]>last, "Invalid frame time")
        last=frame["ms"]
        joints=frame["joints"]
        require(isinstance(joints,list) and len(joints)==17, "Expected 17 MoveNet keypoints")
        for index,joint in enumerate(joints):
            require(isinstance(joint,list) and len(joint)==3 and number(joint[2],0,1), "Invalid keypoint")
            require(index>=5 or (joint[0] is None and joint[1] is None),"Face landmarks must be masked")
            if joint[0] is None or joint[1] is None:
                require(joint[0] is None and joint[1] is None, "Masked coordinates must both be null")
            else:
                require(number(joint[0],-10,10) and number(joint[1],-10,10) and joint[2]>=.35, "Invalid normalized landmark")
        required = {"squat": ([5,11,13,15],[6,12,14,16]), "pushup": ([5,7,9,11,15],[6,8,10,12,16]), "bicep_curl": ([5,7,9,11],[6,8,10,12])}[exercise]
        if view == "front":
            required = ([11,12,13,14,15,16],)
        visible += any(all(joints[index][0] is not None for index in side) for side in required)
    require(visible/len(frames)>=.7, "Less than 70% of frames have required visible joints")
    events=row["rep_events_ms"]
    require(isinstance(events,list) and all(number(event,frames[0]["ms"],last) for event in events) and events==sorted(set(events)), "Invalid manual rep event times")
    require(bool(events) or "incomplete_range" in labels or "incomplete_depth" in labels, "No completed reps or incomplete movement label")
    return row


def prepare(root, seed, *, synthetic=False):
    rows=read_collection(root/"raw","clips*.jsonl")
    validated=[]
    seen=set()
    fingerprints=set()
    for i,row in enumerate(rows,1):
        try:
            validate_clip(row)
            require(row["clip_id"] not in seen,"Duplicate clip ID")
            fingerprint=hashlib.sha256(canonical_bytes(row["frames"])).hexdigest()
            require(fingerprint not in fingerprints,"Duplicate landmark sequence")
            seen.add(row["clip_id"]);fingerprints.add(fingerprint)
            validated.append(row)
        except (ValueError,TypeError,KeyError) as error:
            raise ValueError(f"Clip {i}: {error}") from None
    splits=group_split(validated,"participant_id",seed)
    coverage={name:dict(Counter(row["exercise"] for row in rows)) for name,rows in splits.items()}
    require(all(set(counts)==set(LABELS) for counts in coverage.values()), "Every split must contain all three exercises; collect more participants or balance the recordings")
    imbalance={name:{exercise:{label:sum(row["exercise"]==exercise and label in row["mistakes"] for row in rows)
                   for label in sorted(set().union(*views.values()))} for exercise,views in LABELS.items()} for name,rows in splits.items()}
    return write_version(root,{name+".jsonl":rows for name,rows in splits.items()},{
        "source":"consented local pose collection","license":"participant permission for AI Gym model development",
        "synthetic":synthetic,"seed":seed,"split_version":"participant-v1","exercise_counts":coverage,
        "mistake_counts":{name:label_counts(rows,"mistakes") for name,rows in splits.items()},
        "per_exercise_mistake_counts":imbalance, "training_ready":False, "review_required":"Review per-view class balance and independent labels before approving training",
        "sample_count":len(validated),"consent_basis":"explicit adult consent and independent labels",
    })
