"""Deterministic, private dataset preparation helpers."""
import hashlib
import json
import math
import random
import re
from collections import Counter
from pathlib import Path

SPLITS = ("train", "validation", "test")
ID_PATTERN = re.compile(r"^[a-f0-9]{32}$")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def number(value, lower, upper):
    return type(value) in (int, float) and math.isfinite(value) and lower <= value <= upper


def read_jsonl(path):
    if not path.is_file():
        raise ValueError("Missing input: " + path.name)
    rows = []
    for line_number, line in enumerate(path.read_text(encoding="utf-8-sig").splitlines(), 1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
            require(isinstance(row, dict), "Expected JSON object")
            rows.append(row)
        except (ValueError, TypeError):
            raise ValueError(f"Invalid JSON object on line {line_number}") from None
    require(rows, "Input contains no records")
    return rows


def read_collection(root, pattern):
    paths=sorted(root.glob(pattern))
    require(paths,"Missing input: "+pattern)
    return [row for path in paths for row in read_jsonl(path)]


def group_split(rows, group_key, seed=42):
    groups = sorted({row[group_key] for row in rows})
    require(len(groups) >= 3, "At least three distinct participant groups are needed for three nonempty splits")
    random.Random(seed).shuffle(groups)
    validation = max(1, round(len(groups) * .15))
    test = max(1, round(len(groups) * .15))
    assignment = {group: ("test" if i < test else "validation" if i < test + validation else "train")
                  for i, group in enumerate(groups)}
    return {split: [row for row in rows if assignment[row[group_key]] == split] for split in SPLITS}


def canonical_bytes(rows):
    return "".join(json.dumps(row, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n" for row in rows).encode("utf-8")


def write_version(root, datasets, metadata):
    """Write immutable content-addressed versions, including checksums of every split."""
    files = {name: canonical_bytes(rows) for name, rows in datasets.items()}
    hashes = {name: hashlib.sha256(content).hexdigest() for name, content in files.items()}
    identity = hashlib.sha256(canonical_bytes([{"files": hashes, "metadata": metadata}])).hexdigest()
    version = "v1-" + identity[:16]
    destination = root / version
    manifest = {"version": version, "sha256": identity, "files": hashes,
                "counts": {name: len(rows) for name, rows in datasets.items()}, **metadata}
    if destination.exists():
        require((destination / "manifest.json").is_file(), "Incomplete version exists; inspect it before retry")
        existing = json.loads((destination / "manifest.json").read_text())
        require(existing == manifest and all((destination / name).is_file() and hashlib.sha256((destination / name).read_bytes()).hexdigest() == digest for name, digest in hashes.items()), "Version exists with inconsistent contents")
        return manifest
    # All files built and validated before publication.
    import tempfile
    import os
    root.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=root, prefix=".prepare-") as temporary:
        staging = Path(temporary) / "version"
        staging.mkdir()
        for name, content in files.items():
            (staging / name).write_bytes(content)
        (staging / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        os.rename(staging, destination)
    return manifest


def label_counts(rows, key):
    return dict(sorted(Counter(label for row in rows for label in row[key]).items()))
