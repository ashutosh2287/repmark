# Form Trainer training

The expanded 2D joint-angle rule baseline uses known exercise and camera view, including
new bicep-curl heuristics. web_baseline.mjs replays the existing TypeScript RepTracker on
normalized squat/push-up validation clips. Bicep curl is unsupported by the existing UI.
The candidate uses a compact CPU temporal CNN with resampled 10 Hz keypoints, confidence
and presence masks, view input, exercise classification, scoped multi-label mistakes, and
clip-level rep-count regression. Random seed 42 and deterministic Torch operations are used.

Run python -m ai form_trainer train after approving thresholds, reviewing a real dataset
version, collecting positive/negative labels in every train and validation exercise/view,
and installing pinned dependencies with permission. No Torch installation or real training
was performed. Unit fixtures only verify logic. Clip-level rep regression is not live
event timing; phone latency and event performance require Phase 4.

MoveNet's 17 2D joints can support projected angle and alignment cues only in a suitable view.
Frontal and side labels are separate. Depth, rotation, muscle loading and injury risk cannot
be established from this data. A controlled comparison with MediaPipe's additional landmarks
is required if labeled recordings show observable mistakes are consistently missed; no
MediaPipe weights or datasets were downloaded, and no comparative accuracy claim is made.
