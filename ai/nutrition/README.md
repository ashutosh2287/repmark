# AI Nutrition

Architecture: Linear regression baseline, LightGBM and XGBoost

Baseline: `src/lib/nutrition.ts and src/lib/recipes.ts`

Proposed prediction is next-week measured weight change in kg; target approval is pending. The existing calculator and meal planner remain authoritative; reference food composition is not a supervised outcome dataset.

## Commands from repository root

```powershell
python -m ai nutrition status
python -m ai nutrition prepare
python -m ai nutrition train
python -m ai nutrition evaluate
```

The prepare command validates and versions local dataset inputs. Training requires approved thresholds and reviewed datasets; held-out evaluation remains phase-gated. See DATASET_CARD.md for collection, schema, sources, actual counts and limitations.

## Dataset prerequisites

- User approval of prediction target
- Consented longitudinal measured weight, actual intake and activity records
- User-separated chronological splits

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
