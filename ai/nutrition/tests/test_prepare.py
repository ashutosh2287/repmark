"""Synthetic measurement fixtures exercise transformation logic only."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from ai.nutrition.prepare import derive, prepare, validate_day


def fixture(person,day,weight=70):
    return {"participant_id":f"{person:032x}","day":day,"consent":True,"personalization_eligible":True,"age":25,"sex":"unspecified",
            "height_cm":170,"weight_kg":weight,"intake_kcal":2200,"intake_complete":True,"steps":7000,"active_minutes":40,"resistance_minutes":20}


class NutritionPreparationTest(unittest.TestCase):
    def test_targets_and_no_future_features(self):
        rows=[fixture(1,day,70 if day<7 else 71) for day in range(14)]
        weekly,maintenance=derive(rows)
        self.assertEqual(weekly[0]["mean_weight_kg"],70)
        self.assertEqual(weekly[0]["target_weight_change_kg"],1)
        self.assertEqual(maintenance,[])
        weekly,maintenance=derive([fixture(1,day) for day in range(28)])
        self.assertEqual(maintenance[0]["target_stable_intake_kcal"],2200)
        self.assertNotIn("mean_intake_kcal",maintenance[0])
        self.assertEqual(derive([fixture(1,day) for day in range(14) if day!=5]),([],[]))

    def test_synthetic_splits_and_eligibility(self):
        rows=[fixture(person,day) for person in range(1,5) for day in range(28)]
        with TemporaryDirectory() as directory:
            root=Path(directory);(root/"raw").mkdir()
            (root/"raw"/"daily.jsonl").write_text("".join(json.dumps(row)+"\n" for row in rows))
            manifest=prepare(root,42,synthetic=True)
            self.assertTrue(manifest["synthetic"])
            self.assertEqual(len(manifest["counts"]),6)
            self.assertEqual(manifest,prepare(root,42,synthetic=True))
            for target in ("weekly","maintenance"):
                people=[]
                for split in ("train","validation","test"):
                    lines=(root/manifest["version"]/(target+"_"+split+".jsonl")).read_text().splitlines()
                    people.append({json.loads(line)["participant_id"] for line in lines})
                self.assertFalse(people[0]&people[1] or people[0]&people[2] or people[1]&people[2])
        row=fixture(1,1);row["age"]=16
        with self.assertRaises(ValueError): validate_day(row)
        row=fixture(1,1);row["intake_complete"]=False
        with self.assertRaises(ValueError): validate_day(row)
