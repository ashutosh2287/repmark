import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from ai.coach.prepare import prepare


class CoachPreparationTest(unittest.TestCase):
    def test_authored_data_split_and_review_gate(self):
        # Private, locally authored evaluation materials are optional in fresh checkouts.
        source=Path(__file__).resolve().parents[1]/"data"/"raw"
        if not (source/"knowledge.jsonl").is_file():
            self.skipTest("Local authored dataset unavailable")
        with TemporaryDirectory() as directory:
            root=Path(directory);(root/"raw").mkdir()
            for path in source.glob("*.jsonl"):
                (root/"raw"/path.name).write_bytes(path.read_bytes())
            manifest=prepare(root,42)
            self.assertGreaterEqual(manifest["counts"]["evaluation_test.jsonl"],100)
            self.assertGreater(manifest["counts"]["evaluation_validation.jsonl"],0)
            self.assertEqual(manifest["counts"]["coaching_train.jsonl"],manifest["approved_training_examples"])
            self.assertEqual(manifest,prepare(root,42))
            # Explicitly duplicate a held-out question to verify leakage rejection.
            examples=root/"raw"/"coaching_examples.jsonl"
            rows=[json.loads(line) for line in examples.read_text(encoding="utf-8").splitlines()]
            rows[0]["question"]=json.loads((root/"raw"/"evaluation_questions.jsonl").read_text(encoding="utf-8").splitlines()[0])["question"]
            examples.write_text("".join(json.dumps(row)+"\n" for row in rows),encoding="utf-8")
            with self.assertRaises(ValueError):prepare(root,42)
