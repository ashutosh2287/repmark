"""Structured stage status logs; never log training rows or account data."""
import json
from datetime import datetime, timezone


def log_status(model: str, stage: str, status: str, message: str) -> None:
    print(json.dumps({
        "time": datetime.now(timezone.utc).isoformat(),
        "model": model,
        "stage": stage,
        "status": status,
        "message": message,
    }))
