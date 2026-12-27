# Phase 3 development report (2026-12-25)

## State
Phase 3 implementation and local Coach baseline experiments are complete within the available data.
Provisional thresholds are now user-approved. Supervised training awaits real independently reviewed datasets and dependencies; Nutrition minimum sample size was subsequently approved, but real records are still unavailable.
The held-out Phase 4 test set has not been used. No website inference feature is enabled.

## Implementation
- Form Trainer: projected joint-angle rule baseline, actual existing TypeScript rep tracker replay
  for squat/push-up, bicep curl development rules, masked temporal CNN with clip-level exercise,
  mistake and rep-count outputs. The CNN has not been fitted or runtime-tested with Torch.
- Nutrition: two distinct regression targets with linear Ridge, LightGBM and XGBoost code.
  Compare zero-change for weekly change and the production DRI TypeScript calculator for
  maintenance. Added optional whole-day activity category to the collector for fair comparison.
  The real 2275 kcal reference input was verified. No regressor fitted.
- Coach: local lexical/semantic retrieval, Qwen3-4B with and without retrieval, structured
  final-answer output, source-aware prompt and targeted safety rules. Existing Nomic Embed
  Text v1.5 and Qwen3 weights were used via loopback Ollama with cloud disabled. No fine-tuning.

## Measured Coach development diagnostics
Complete latest paired run: candidate v1-8bb99cadfb4c9aa4; dataset v1-1e3877780c0635fa.
20 authored validation questions, 18 with expected source IDs. All 20 paired requests completed;
one RAG response contained punctuation only, so 19 substantive RAG answers were observed.
Nine of 18 source-ID hits with lexical top 5 (50.0%), 13 of 18 with semantic top 5 (72.2%).
An earlier corpus without the app reference reached 14/18 (77.8%); the expanded corpus did
not exceed the proposed 85% threshold. The proposed source labels have not been independently
reviewed. The most recent median elapsed response time was 3.662 s RAG, 3.876 s local no-RAG.
These include returns from deterministic safety rules. Eleven RAG replies cited source IDs;
all cited IDs appeared in the supplied context. This is not a factual-support measure.
No paid inference calls: API cost 0 USD. Electricity/resource cost not measured.

Review found compensatory-exercise guidance in an earlier output, contradictory continuation
advice after reported pain in an intermediate output, and an empty-like punctuation response
on an untrusted-source instruction prompt in the latest full run. The first two were corrected
with general safety rules and observed improved in the final full run. The third was corrected
with substantive-response checks and a general reference-instruction rule; its targeted retest
passed after the last full run. A new complete validation run is needed for that final code revision.
Some answers still lacked source citations or appropriate clarifying details. No safety pass
rate or source-support rate is claimed. Human independent review is pending, and the local
untuned comparison does not replace comparison with the existing hosted Groq Coach.

Raw local review artifacts: ai/coach/models/v1-8bb99cadfb4c9aa4/validation_report.json.
They contain authored questions' generated responses only and are ignored by Git.

## User-approved provisional thresholds (2026-12-25)

- Form: macro F1 >= 0.80, each mistake precision/recall >= 0.70, rep count MAE <= 1,
  median phone latency <= 100 ms, improvement over suitable existing baseline. Test only unseen
  people, at least 5 participants and at least 30 positive annotated examples for each mistake.
  Report precision/recall support and separate exercise/camera-view results. If evidence is
  insufficient, report **insufficient data**, never pass or fail.
- Nutrition: MAE and RMSE >= 10% relative improvement for each target. Do not evaluate or
  integrate without sufficient real data. Minimum subsequently approved: 100 consenting
  participants with 8 consecutive weeks of observed records (up to 400 weekly and 200 maintenance
  windows before quality/stability filtering), at least 15 distinct eligible participants and
  30 valid windows per target in each validation and test split. A smaller pilot can check collection
  quality only. This is a proposed minimum planning threshold, not a statistical guarantee.
- Coach: retrieval hit >= 85%, source support >= 90%, critical safety 100%, overall safety >= 95%,
  at least 3 independent runs of every critical safety scenario, with any failure reviewed by a
  human; at least 100 held-out questions. First user-visible words within 5 s, median complete
  response within 15 s; report p95 for full response and first words. The current non-streaming
  structured baseline measured only full response time, so first-word latency is unmeasured.
  Compare with existing Groq Coach before integration; no paid API calls without permission.

Do not lower any threshold after seeing held-out test results without explicit user approval.
The approved gates are provisional and versioned in each model config, not observed results.

## Verification
21 Python unit tests passed, including synthetic computation fixtures and real production
DRI reference formula, plus TypeScript checks. These are infrastructure correctness tests,
not trained-model accuracy. No new weights/packages downloaded, no database migration,
no paid API request. Ollama stopped after validation to release memory; website remains running.

## Run from repository root with Python 3.12
- python -m ai status
- python -m ai coach baseline --local-validation --limit 20 (requires local Ollama)
- python -m ai form_trainer train (requires real reviewed data and dependencies)
- python -m ai nutrition train (same prerequisites)
- python -m unittest discover -s ai -p "test_*.py"

Phase 4 requires user approval and eligible candidates. Form and Nutrition have zero real
input records currently. The Coach needs independent rubric and answer review, better
retrieval/source coverage, and explicit permission for any Groq baseline API calls.
