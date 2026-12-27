# AI Form Trainer

Architecture: MoveNet + small temporal neural network

Baseline: `src/lib/rep-tracking.ts and src/lib/form-intelligence.ts`

MoveNet remains on-device. Store timestamped normalized landmarks and confidence masks; review the need for MediaPipe before choosing mistake labels.

## Commands from repository root

```powershell
python -m ai form_trainer status
python -m ai form_trainer prepare
python -m ai form_trainer train
python -m ai form_trainer evaluate
```

The prepare command validates and versions local dataset inputs. Training requires approved thresholds and reviewed datasets; held-out evaluation remains phase-gated. See DATASET_CARD.md for collection, schema, sources, actual counts and limitations.

## Dataset prerequisites

- Consented squat, push-up and bicep curl sequences
- Independent rep and mistake labels
- Participant-separated train, validation and test splits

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
