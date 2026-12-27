# AI Coach

Architecture: RAG with an existing open-weight LLM; optional LoRA/QLoRA after evaluation

Baseline: `src/app/api/groq/stream/route.ts`

Start with lexical retrieval and Qwen3 via local Ollama. Evaluate retrieval and prompting before selecting fine-tuning packages or weights. No external calls during infrastructure checks.

## Commands from repository root

```powershell
python -m ai coach status
python -m ai coach prepare
python -m ai coach train
python -m ai coach evaluate
```

The prepare command validates and versions local dataset inputs. Training requires approved thresholds and reviewed datasets; held-out evaluation remains phase-gated. See DATASET_CARD.md for collection, schema, sources, actual counts and limitations.

## Dataset prerequisites

- License-reviewed knowledge passages with source and date
- At least 100 held-out evaluation questions
- Separate reviewed coaching examples

## Layout

- `config.json` - architecture, versioning, seed, license sources, metrics and feature flag.
- `requirements.txt` - proposed exact direct versions, not installed.
- `data/` - private versioned datasets and manifests, ignored by Git.
- `training/` - future baseline and candidate training implementation.
- `evaluation/` - future held-out evaluation.
- `inference/` - future versioned inference adapter.
- `tests/` - infrastructure and later model tests.
- `models/` - private trained artifacts and manifests, ignored by Git.

The config points to the current prepared dataset version when available. Candidate artifact versions are assigned when created. Thresholds require approval before training.
