import unittest
from ai.shared.config import load_config


class ConfigTest(unittest.TestCase):
    def test_phase_one_defaults(self):
        config = load_config("form_trainer")
        self.assertEqual(config["seed"], 42)
        self.assertFalse(config["feature_enabled"])
        self.assertTrue(config["dataset_version"] is None or config["dataset_version"].startswith("v1-"))
        self.assertTrue(config["model_version"] is None or config["model_version"].startswith("v1-"))
        self.assertTrue(config["approved_thresholds"] is None or isinstance(config["approved_thresholds"],dict))
        self.assertTrue(config["dataset_prerequisites"])
