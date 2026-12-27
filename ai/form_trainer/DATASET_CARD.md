# Form Trainer dataset card

## Purpose and actual size
Exercise recognition, clip-level multi-label form feedback and manually marked rep completion events.
As of 2026-12-25, 0 consented clips have been supplied. No real prepared dataset exists.
Synthetic fixtures are temporary unit-test data only and are never used to report accuracy.

## Source and license
Local adult participants, with explicit consent for AI Gym model development and a separate
observer annotation confirmation. Use randomized participant and clip IDs. Preserve a consent
record privately and support withdrawal before training. MoveNet Lightning v4 is Apache-2.0
(https://www.kaggle.com/models/google/movenet/tfJs/singlepose-lightning/4).
No third-party video dataset is imported. No raw camera video, image, audio, names or face landmarks
are exported. Body landmark sequences remain sensitive and require restricted local storage.

## Record schema
One JSON object per clip in `data/raw/clips*.jsonl`. Required fields are enforced in
`prepare.py`: clip_id and participant_id (32 hexadecimal random IDs), exercise, camera_angle,
consent, adult, model, fps_target, frames, rep_events_ms, mistakes, annotation_reviewed.
Each frame includes monotonic elapsed milliseconds and 17 [x,y,confidence] entries in MoveNet order.
Coordinates are pelvis-relative and scaled by visible torso length; confidence below 0.35 or
missing torso anchors masks coordinates. Face keypoints are always masked. Target sampling is
10 Hz; actual timestamps are retained. A clip spans up to 60 seconds. Rep event timestamps
are human-entered completion markers, not the existing rep counter output.

## Label guide
Agree on the intended comfortable range with the participant first. Labels describe observable
deviations from that intended movement; no universal medical thresholds or diagnosis.
An independent observer marks the clip, confirms completion timestamps, and skips uncertain
or occluded examples. Empty mistake list means none of the listed view-specific issues observed.

| Exercise | Required view | Clip-level mistake labels |
|---|---|---|
| Squat | Side | incomplete_depth: hip fails to reach agreed depth; excess_torso_lean: visibly more forward lean than intended |
| Squat | Front | inward_knees: visible inward movement relative to feet |
| Push-up | Side | incomplete_range: turns before agreed endpoint; sagging_hips: hips below body line; raised_hips: hips above body line |
| Bicep curl | Side | incomplete_range: turns before agreed endpoint; torso_swing: trunk rocks; elbow_drift: upper arm moves forward/back |

Never induce painful or unsafe movement to produce an error label. Record naturally occurring
safe variations, and use knowledgeable review. These are clip-level labels; exact mistake
intervals and 3D judgments are outside the current schema. Side and front observations are
not interchangeable.

## Collection checklist
- Enable the local website collection route (see ai/README.md).
- Obtain adult consent and use the same random participant ID for all sessions.
- Position camera so relevant joints stay visible; include variety of participants, clothing,
  lighting, body proportions, devices and exercise pace.
- Record several controlled repetitions; independent observer uses Mark completed rep.
- Verify timestamps and mark only visible labels; export each session under a unique filename.
- A proposed pilot is 30 or more consenting adults, three or more clips per exercise/view,
  with positives and negatives for each label. This is a collection target, not evidence of
  statistical adequacy. The split requires at least three distinct participants and three
  exercises in every split. For reliable performance estimates, substantially more diverse
  participants and label-balanced data may be required.
- Run `python -m ai form_trainer prepare`.

The validator rejects duplicate IDs or exact sequences, invalid numeric ranges, missing
consent and incompatible labels, and requires at least 70% coverage of needed joints.
The deterministic 70/15/15 approximate split groups by participant, reports per-exercise
and per-mistake balance, and requires all exercise classes in each split. Rare labels,
person identity reuse, reviewer disagreement and 2D perspective limits need manual review.
No training readiness is claimed from a valid split alone.
