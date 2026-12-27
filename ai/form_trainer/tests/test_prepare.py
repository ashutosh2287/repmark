"""Synthetic infrastructure fixtures only; no real-world performance tests."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from ai.form_trainer.prepare import LABELS, prepare, validate_clip
from ai.shared.datasets import group_split


def fixture(participant, exercise, idx):
    frames=[{"ms":i*100,"joints":[[None,None,0]]*5+[[.1+idx/1000,i/100,.9]]*12} for i in range(30)]
    return {"clip_id":f"{idx:032x}","participant_id":f"{participant:032x}","exercise":exercise,"camera_angle":"side","consent":True,"adult":True,
            "model":"movenet-singlepose-lightning-v4","fps_target":10,"frames":frames,"rep_events_ms":[1000,2000],"mistakes":[],"annotation_reviewed":True}


class FormPreparationTest(unittest.TestCase):
    def test_synthetic_split_is_person_disjoint_and_version_repeatable(self):
        rows=[fixture(person,exercise,person*10+index) for person in range(1,5) for index,exercise in enumerate(LABELS)]
        with TemporaryDirectory() as directory:
            root=Path(directory);(root/"raw").mkdir()
            (root/"raw"/"clips.jsonl").write_text("".join(json.dumps(row)+"\n" for row in rows))
            manifest=prepare(root,42,synthetic=True)
            self.assertTrue(manifest["synthetic"])
            self.assertEqual(manifest,prepare(root,42,synthetic=True))
            participants=[]
            for name in ("train","validation","test"):
                lines=(root/manifest["version"]/(name+".jsonl")).read_text().splitlines()
                participants.append({json.loads(line)["participant_id"] for line in lines})
            self.assertFalse(participants[0]&participants[1] or participants[0]&participants[2] or participants[1]&participants[2])

    def test_missing_and_invalid_annotations(self):
        row=fixture(1,"pushup",1)
        row["mistakes"]=["inward_knees"]
        with self.assertRaises(ValueError): validate_clip(row)
        row["mistakes"]=[];row["consent"]=False
        with self.assertRaises(ValueError): validate_clip(row)
        with self.assertRaises(ValueError): group_split([fixture(1,"squat",1)],"participant_id")
