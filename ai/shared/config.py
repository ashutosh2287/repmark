"""Read model configurations without importing ML frameworks."""
import json
from pathlib import Path

AI_ROOT = Path(__file__).resolve().parents[1]
MODEL_IDS = ("form_trainer", "nutrition", "coach")


def load_config(model_id: str) -> dict:
    if model_id not in MODEL_IDS:
        raise ValueError("Unknown model")
    path = AI_ROOT / model_id / "config.json"
    config = json.loads(path.read_text(encoding="utf-8"))
    if config["schema_version"] != 1 or config["model_id"] != model_id:
        raise ValueError(f"Invalid configuration for {model_id}")
    if not isinstance(config["seed"], int) or not isinstance(config["feature_enabled"], bool):
        raise ValueError("Invalid seed or feature flag")
    return config
