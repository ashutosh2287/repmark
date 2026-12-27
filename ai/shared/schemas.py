"""Shared provenance envelopes; task-specific row schemas arrive in Phase 2."""
from dataclasses import dataclass
import re


@dataclass(frozen=True)
class DatasetManifest:
    version: str
    sha256: str
    source: str
    license: str
    consent_basis: str
    sample_count: int
    split_version: str
    synthetic: bool

    def validate(self) -> None:
        if not all(isinstance(value, str) and value.strip() for value in (
            self.version, self.source, self.license, self.consent_basis, self.split_version
        )):
            raise ValueError("Dataset provenance fields must be explicit")
        if not re.fullmatch(r"[0-9a-f]{64}", self.sha256):
            raise ValueError("Dataset checksum must be SHA-256")
        if type(self.sample_count) is not int or self.sample_count < 1:
            raise ValueError("Dataset must contain samples")
        if type(self.synthetic) is not bool:
            raise ValueError("Synthetic status must be explicit")


@dataclass(frozen=True)
class ModelManifest:
    version: str
    dataset_version: str
    config_sha256: str
    seed: int
    artifact_sha256: str

    def validate(self) -> None:
        if not self.version.strip() or not self.dataset_version.strip():
            raise ValueError("Model and dataset versions are required")
        for digest in (self.config_sha256, self.artifact_sha256):
            if not re.fullmatch(r"[0-9a-f]{64}", digest):
                raise ValueError("Model and config checksums must be SHA-256")
        if type(self.seed) is not int:
            raise ValueError("Model seed must be an integer")
