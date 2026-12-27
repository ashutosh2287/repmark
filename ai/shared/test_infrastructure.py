import contextlib
import io
import unittest
from unittest.mock import patch
from tempfile import TemporaryDirectory
from pathlib import Path
from ai.__main__ import main
from ai.shared.config import MODEL_IDS, load_config
from ai.shared.evaluation import regression_errors
from ai.shared.schemas import DatasetManifest, ModelManifest


class InfrastructureTest(unittest.TestCase):
    def test_status_and_phase_gates(self):
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(main(["status"]), 0)
            with TemporaryDirectory() as temporary, patch("ai.__main__.AI_ROOT", Path(temporary)):
                for model in MODEL_IDS:
                    for stage in ("prepare","train","evaluate"):
                        self.assertEqual(main([model, stage]), 2)

    def test_unknown_model(self):
        with self.assertRaises(ValueError):
            load_config("unknown")

    def test_manifest_validation_with_synthetic_fixture(self):
        manifest = DatasetManifest("test-fixture", "a" * 64, "synthetic unit fixture",
                                   "test-only", "no human data", 2, "fixture-split", True)
        manifest.validate()
        with self.assertRaises(ValueError):
            DatasetManifest("test-fixture", "invalid", "", "", "", 0, "", True).validate()
        ModelManifest("test-model", "test-fixture", "a" * 64, 42, "b" * 64).validate()

    def test_metrics_on_synthetic_numbers(self):
        self.assertEqual(regression_errors([1, 3], [2, 2]), {"mae": 1, "rmse": 1})
        with self.assertRaises(ValueError):
            regression_errors([], [])
        with self.assertRaises(ValueError):
            regression_errors([1], [float("nan")])
