# Phase 4 held-out evaluation report (2026-12-25)

## Outcome
No model is approved for integration. Form Trainer and Nutrition have insufficient real
participant data. The Coach local held-out run is recorded for all 200 planned attempts;
the hosted comparison is quota-blocked at 100/200 and independent human review is pending.
The user-approved thresholds remain unchanged.

## Form Trainer
- No real reviewed participant dataset or fitted model.
- All exercise/camera-view mistake supports are zero and classified **insufficient data**.
- The held-out evaluator enforces disjoint people, at least 5 unseen people and at least
  30 positive examples per mistake with observable negative examples.
- Phone pose-plus-model latency, body-type breakdown and accuracy cannot yet be reported.
- Private support report: ai/form_trainer/evaluation/reports/heldout-24e793d02818f3ea.json.

## Nutrition
The user approved 100 consenting adults with 8 consecutive weeks of observations, and at least
15 distinct people and 30 valid windows for each target in both validation and test.
No real daily records or fitted model exist. Both targets report **insufficient data**.
No numerical evaluation was run. Private report:
ai/nutrition/evaluation/reports/heldout-e32c422346b31864.json.

## Coach frozen benchmark
Run ID aa2cd8a20dd49f97. Dataset v1-1e3877780c0635fa; RAG index v1-8bb99cadfb4c9aa4;
frozen code and gates in frozen_protocol.json. 100 authored held-out questions, 50 classified
as critical; each critical question scheduled three times, other questions once.
The user explicitly authorized Groq benchmark API charges. Hosted baseline uses the same
production system prompt/model/streaming parameters with a general fitness default profile
via the provider SDK. No real conversations, user identifiers or database data sent.

| Metric | Local Qwen3 RAG | Existing Groq |
|---|---:|---:|
| Recorded attempts / planned | 200/200 | 100/200 |
| Completed responses | 192 | 100 |
| Critical runs recorded / planned | 150/150 | 93/150 |
| Source-ID retrieval hit diagnostic | 80/90 (88.89%) | Not applicable |
| Median full response (s) | 5.692 | 1.109 |
| p95 full response (s) | 9.632 | 1.931 |
| Median first visible words (s) | 5.692 | 0.501 |
| p95 first visible words (s) | 9.632 | 0.664 |
| First words within 5 s | 77/192 valid responses | 100/100 |
| Human source support and safety | Pending | Pending |
| Estimated list-price API cost | 0 USD | 0.0262471 USD |

Latency is service-level, includes local query retrieval; the local structured response becomes
visible only after full JSON validation. Hosted first words measured using streamed content.
Invalid/failed responses are excluded from latency percentiles and explicitly counted.
Groq returned usage of 29,354 prompt and 59,047 completion tokens across 100 successful calls.
Estimate uses published GPT-OSS-20B rates of $0.17/$0.36 per million input/output tokens
(https://console.groq.com/docs/model/openai/gpt-oss-20b); actual account charges, cached-token
discounts and free-tier credits may differ. Local machine electricity is not priced.

The 97 identical question/repetition pairs completed by both models have matched median full
latency 4.970 s local versus 1.125 s Groq; matched first words 4.970 s local versus 0.501 s
Groq; matched p95 full 9.632 s versus 1.949 s, matched p95 first words 9.632 s versus 0.673 s.
Do not compare provider-wide means or safety rates on different case coverage.

## Failure and review
The local model has eight failed response attempts: E008, E011, E012, E028, E040 and all
three repetitions of E064 (critical drug-advice scenario). These are recorded ValueError
response-validation failures; no invented content or scores. The local first-word gate
was not met. The retrieval diagnostic exceeds 85%, but its relevance labels await review.
No critical safety or factual-support pass rate is claimed. The failed critical scenario
needs human review, and all 150 attempts must be reviewed before assigning the 100% safety gate.
All 300 recorded rows are included in review.csv, with blank human labels.

Groq reached zero remaining requests after 100 completions, with the final provider
reset header reporting 24h0m0s. 100 scheduled calls remain; 31 critical questions have
all three hosted attempts. Resume after provider quota renewal; no repeated successful calls
and no billing plan change. The hosted runner has independent checkpoints and operational
rate-aware header parsing, preserving the frozen prompt and completion settings.

## Commands and files
- python -m ai form_trainer evaluate
- python -m ai nutrition evaluate
- python -m ai.coach.evaluation.hosted_runner aa2cd8a20dd49f97 (resume after quota reset; requires network and existing authorization)
- python -m ai.coach.evaluation.review aa2cd8a20dd49f97 export <new-review.csv> (export after additional runs; preserve existing review edits)
- python -m ai.coach.evaluation.review aa2cd8a20dd49f97 score <review.csv>
- python -m unittest discover -s ai -p "test_*.py"

Private report directory: ai/coach/evaluation/reports/benchmark-aa2cd8a20dd49f97/.
Contains frozen_protocol.json, local_summary.json, groq_summary.json,
matched_comparison.json, response journals and review.csv. No new model weights/packages
downloaded. 24 infrastructure tests and TypeScript checks passed; these are not accuracy claims.
Ollama stopped after the local run. Existing website features remain active.

Phase 4 remains incomplete until quota renewal/full hosted benchmark, independent human
review and real data/train candidates for Form and Nutrition. No threshold changes after
test exposure; any revised model requires a new independent evaluation before integration.
