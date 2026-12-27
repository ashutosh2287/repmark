"""Synthetic geometric unit fixtures. No real exercise accuracy measurements."""
import unittest
from ai.form_trainer.training.baseline import angle,deviations,LABEL_KEYS
from ai.form_trainer.training.train import encode_clip,label_targets,metrics,existing_web_rep_reference
from ai.form_trainer.tests.test_prepare import fixture


class BaselineTest(unittest.TestCase):
    def test_angle_and_missing(self):
        self.assertAlmostEqual(angle((1,0),(0,0),(0,1)),90)
        self.assertIsNone(angle(None,(0,0),(0,1)))

    def test_temporal_encoding_and_mask(self):
        clip=fixture(1,"pushup",1)
        clip["mistakes"]=["sagging_hips"]
        encoded=encode_clip(clip)
        self.assertEqual(len(encoded[0]),70)
        self.assertEqual(encoded[0][:20],[0.]*20)
        target,scope=label_targets(clip)
        self.assertEqual(scope[LABEL_KEYS.index(("pushup","side","sagging_hips"))],1)
        self.assertEqual(target[LABEL_KEYS.index(("pushup","side","sagging_hips"))],1)
        self.assertEqual(scope[LABEL_KEYS.index(("squat","front","inward_knees"))],0)
        self.assertIn("rep_count",deviations(clip))
        self.assertEqual(existing_web_rep_reference([clip,fixture(1,"bicep_curl",2)])["supported_clips"],1)
        self.assertEqual(metrics([clip],[{"mistakes":["sagging_hips"],"rep_count":2}])["rep_count_mae"],0)
