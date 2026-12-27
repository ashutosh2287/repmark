import unittest
from ai.form_trainer.evaluation.evaluate import support_report
from ai.form_trainer.tests.test_prepare import fixture

class EvaluationSupportTest(unittest.TestCase):
    def test_insufficient_people_and_mistakes(self):
        rows=[fixture(person,"squat",person) for person in range(1,5)]
        report=support_report(rows,{"minimum_unseen_test_people":5,"minimum_positive_examples_per_mistake":30})
        self.assertFalse(report["sufficient"])
        self.assertEqual(report["unseen_people"],4)
        self.assertTrue(all(value["status"]=="insufficient data" for value in report["labels"].values()))
