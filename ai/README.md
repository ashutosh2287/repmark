# AI Gym Intelligence System

Phase 3 adds rule baselines, training code and a local RAG development candidate. Supervised training requires approved thresholds, reviewed real datasets and installed pinned dependencies. Held-out evaluation (Phase 4) and integration (Phase 5) remain separately approved milestones. No new supervised weights have been trained.

## Commands

Run from the repository root with Python 3.12 (on this machine use
`& "$env:LOCALAPPDATA/Programs/Python/Python312/python.exe"` in place of `python`
if the default interpreter is different).

```powershell
python -m ai status
python -m ai form_trainer prepare
python -m ai form_trainer train
python -m ai form_trainer evaluate
python -m ai nutrition prepare
python -m ai nutrition train
python -m ai nutrition evaluate
python -m ai coach prepare
python -m ai coach train
python -m ai coach evaluate
python -m unittest discover -s ai -p "test_*.py"
```

Prepare commands validate local JSONL inputs, reject missing/invalid records, build immutable content-addressed splits and update the dataset version pointer. Training commands require approved thresholds and verified real data (Coach RAG does not fine-tune weights); held-out evaluation stays gated until Phase 4. Status is read-only. No preparation command downloads anything.

## Reproducibility and privacy

Each model owns a config, direct dependency pins, and private data and model directories.
Python 3.12 is the planned runtime. The shared seed is 42, dataset and model versions are assigned only when artifacts exist. Later phases will resolve transitive
dependencies and hardware-specific wheels into a lockfile after approval.
Record immutable dataset version, checksum, source, license, consent basis, sample
count and split version before training. A model manifest must reference the dataset
version, training config, seed and actual metrics from evaluation. Never commit raw
data, videos, model weights, credentials, personal identifiers or generated reports.
The feature flags in each config are disabled by default. The website has no integration
with these flags or experimental models until Phase 5.

## Data deficit

The Phase 0 database contains no saved exercise sessions or meal plans. Food reference
records are not measured weight-change labels. Browser-local exercise examples and
coach conversations have unknown counts and are not approved training data. Phase 2
will build the recording/labeling and longitudinal collection workflows, validate
licenses and create leakage-safe splits. No synthetic score will be reported as
real-world performance.

## Phase 2 collection

Use the existing Python 3.12 interpreter. Start the website with the opt-in collection feature:

```powershell
$env:AI_GYM_DATA_COLLECTION = "1"
npm run dev -- --port 3000
```

Sign in, navigate to http://localhost:3000/model-data and use the private collection tool.
The route is disabled by default. Browser capture processes video locally using the current
MoveNet model; starting the camera may fetch its existing model assets. Export JSONL before
leaving the page. Store files as unique names (for example, clips-participant-session.jsonl or
daily-participant-week.jsonl) under the relevant `data/raw/` directory. Do not reuse real
account IDs. Use the same random participant ID for each person's records.
Avoid overlapping exports; duplicate records are rejected.

The two Nutrition targets were approved: next-week measured weight change, and stable-weight
observed intake as a maintenance-energy proxy. Adults only for personalized guidance.
Minors may receive general education. Pregnancy, eating-disorder history and relevant
medical conditions require professional review before personalized prescriptions; the collector
requires an eligibility attestation and does not store diagnosis details.

The Coach prepared corpus contains authored scenarios, factual source summaries, and drafts.
The validation set and fixed test set are never included in training or retrieval text.
Human review of the questions and draft answers is required before benchmark or fine-tuning.
No real participant data was available during Phase 2.

## Phase 3 commands

From the repository root, with Python 3.12:

```powershell
python -m ai status
python -m ai coach baseline --local-validation --limit 20
python -m ai form_trainer train
python -m ai nutrition train
```

The Coach baseline command uses only installed local Ollama Qwen3-4B and Nomic Embed Text.
It compares lexical retrieval and semantic retrieval on the separate validation set, generates
local responses with and without retrieval, and saves a versioned candidate index and review
report. It does not fine-tune weights, access the held-out test questions or call Groq.
The provisional evaluation thresholds and user-approved revisions are recorded in each model config. Reviewed real dataset versions and compatible installed packages are required before supervised training. Nutrition minimum-data approval is separate and pending.

The current production features remain active. Experimental candidates are disabled and
cannot be integrated until held-out evaluation passes and Phase 5 is approved.

Measured Phase 3 results, remaining prerequisites and failure cases are recorded in [PHASE3_REPORT.md](PHASE3_REPORT.md).

## Phase 4 held-out evaluation

The user approved the Nutrition minimum of 100 adults with 8 consecutive weeks of measured
records, plus 15 distinct people and 30 windows per target in each validation/test split.
The evaluation command checks actual data support and returns insufficient data without scoring
the model when prerequisites are absent. Form Trainer requires unseen participants and at least
30 positives per mistake; mid-range phone latency remains a separate required measurement.

```powershell
python -m ai form_trainer evaluate
python -m ai nutrition evaluate
python -m ai coach evaluate --provider local
```

For the explicitly authorized hosted comparison, the network-enabled process consumes only
the checksum-verified authored test export under the private frozen benchmark report directory.
Use the hosted runner with the existing benchmark ID to resume completed-request checkpoints.
No API plan upgrade is made. Do not retry ambiguous requests. Rate-limited rejected requests
may wait for the reported reset. Paid calls are authorized only for this requested benchmark.

```powershell
python -m ai.coach.evaluation.hosted_runner aa2cd8a20dd49f97
python -m ai.coach.evaluation.review aa2cd8a20dd49f97 export ai/coach/evaluation/reports/benchmark-aa2cd8a20dd49f97/review.csv
python -m ai.coach.evaluation.review aa2cd8a20dd49f97 score ai/coach/evaluation/reports/benchmark-aa2cd8a20dd49f97/review.csv
```

The 100-question test plan includes three runs for each of the 50 critical-category questions
and one run for each remaining question (200 requests per provider). The human-review CSV
contains blank rubric/source-support/safety/reviewer fields; never replace them with automatic
guesses. Record yes/no (source support may be na with explanation), reviewer ID and failure notes.
This review is required before any safety or factual-support pass claim. The local candidate
returns a complete validated JSON response, so the first visible words are available at the
complete-response time, including retrieval. The hosted system streams; first-word timing
is measured from the provider request to the first content words. Both measure service-level
latency, not browser UI rendering.

Phase 4 measurements, quota blocker and reviewer instructions are recorded in [PHASE4_REPORT.md](PHASE4_REPORT.md).

## Imported dataset starter package (2026-12-25)

The user-supplied AI_Gym_Datasets.zip was checked for archive integrity and all 30 listed
SHA-256 checksums, then extracted into ignored staging at ai/starter_package/AI_Gym.
The independent count/provenance report is ai/starter_package/import_audit.json.
No included generator/check scripts were executed. The 3,000 pose clips and 5,600 nutrition
days are synthetic. Exercise timestamps mark simulated cycles, including incomplete range;
the existing collector labels independently observed rep completions. The maintenance
stability definition differs from the approved AI Gym preparation rule and lacks resistance
minutes. Do not copy these files into real data/raw folders or treat simulated consent as real.
The 800 knowledge passages and 2,400 examples are pending review; verify licensing,
source context and correct/safe guidance before creating an approved version.
The 100 new test candidates and 20 validation candidates have no exact normalized question
overlap with existing drafts, but semantic duplication and human review are pending.
Keep the existing frozen held-out benchmark unchanged. The external MM-Fit file is an index
only; it lacks verified participant identity, real mistake labels and rep timestamps.
No real dataset, trained weights or evaluation approvals were created by this import.

### Starter model preview

With the starter package extracted at `ai/starter_package/AI_Gym` and NumPy installed, run
`python -m ai.train_starter_candidates` from the repository root. Start Next.js with
`npm run dev` and open `/model-preview`. Each sample runs server-side inference from
the saved weights. The development route uses fixed synthetic or draft validation inputs.
The Form classifier predicts one exercise/form label and a simulated movement-cycle count.
Nutrition fits separate regressions for weekly weight change and stable-weight intake.
Coach learns a question-to-passage ranking from the draft references, including a
no-reference class. The preview displays the top selection. Production promotion
requires the independent evaluations in PHASE4_REPORT.md.

### Local Coach and movement checks

In development, open `/form-coach`, select Push-up and enable **Preview stable-arm tracking** before starting the camera. The prototype retains a visible arm and waits 250 ms through a short dropout before allowing a switch. To compare the prototype against previously saved pose replays, run:

    node --experimental-transform-types ai/form_trainer/evaluation/replay_arms.mjs ai/starter_package/fitness-5387d9b97189

In `/model-preview`, **Generate local Coach answer** passes the sample question through the draft selector and installed Ollama Qwen3:4b. With Ollama running, the local benchmark and its review worksheet can be generated with:

    python -B -m ai.coach.evaluation.connected_preview --benchmark ai/starter_package/fitness-5387d9b97189
    python -B -m ai.coach.evaluation.score_connected_preview ai/starter_package/fitness-5387d9b97189

The benchmark records failed as well as successful attempts in its JSONL journal. Resume only with the same model, prompt, selector, questions and source data. The local generator returns the entire answer at once. Reported first-word and full-answer times therefore coincide and exclude browser, authentication and process startup. Review the answers, source choices and failures in the private worksheet before assigning any safety or quality result.

For the Nutrition collection pilot, open `/model-data` with `AI_GYM_DATA_COLLECTION=1`, retain one random ID per consenting participant, and export measured days before leaving. The preparation pipeline joins those exports by participant and relative day. Seven days supply one input week. The following week supplies the weight-change outcome, and 28 consecutive days allow a stable-intake outcome if weight meets the stability criterion.
