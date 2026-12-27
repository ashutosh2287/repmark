# Held-out Form Trainer evaluation

Run python -m ai form_trainer evaluate. A real prepared and independently reviewed dataset
and trained candidate are required. Participants must be disjoint from train and validation.
At least 5 unseen people and 30 positive examples per applicable mistake are required; absent
negative support also prevents meaningful precision assessment. If insufficient, no pass/fail
or artificial scores are emitted. Report mistakes by exercise/view, rep errors, candidate and
expanded rule baseline, plus actual existing web rep replay where supported. Phone pose-plus-model
latency must be independently measured on a mid-range phone. The current collection does not record
body-type groups, so body-type breakdowns require an approved collection method rather than visual
inference. No model may be integrated from this report alone.
