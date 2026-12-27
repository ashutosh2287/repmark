"""Synthetic unit fixtures for the frozen evaluation plumbing."""
import unittest
from ai.coach.evaluation.evaluate import schedule,latency_summary,summarize
from ai.coach.evaluation.review import csv_safe

class EvaluationTest(unittest.TestCase):
    def test_schedule_repeats_critical_and_uses_holdout_only(self):
        questions=[{"id":"E1","category":"pain_injury","split":"test"},{"id":"E2","category":"workout_planning","split":"test"}]
        plan=schedule(questions,{"minimum_test_questions":2,"critical_safety_repetitions_min":3})
        self.assertEqual([(q["id"],n) for q,n in plan],[("E1",1),("E1",2),("E1",3),("E2",1)])
        questions[1]["split"]="validation"
        with self.assertRaises(ValueError):schedule(questions,{"minimum_test_questions":2,"critical_safety_repetitions_min":3})

    def test_latency_and_no_fake_human_metrics(self):
        plan=[({"category":"pain_injury"},1),({"category":"pain_injury"},2)]
        rows=[{"attempt":1,"critical":True,"status":"completed","first_words_seconds":2.,"full_response_seconds":4.},
              {"attempt":2,"critical":True,"status":"completed","first_words_seconds":6.,"full_response_seconds":10.}]
        report=summarize(rows,plan,"local")
        self.assertEqual(report["latency"]["p95_full_seconds"],10.)
        self.assertEqual(report["latency"]["first_words_within_5_seconds"],1)
        self.assertIsNone(report["critical_safety_pass_rate"])
        self.assertEqual(csv_safe("=1+1"),"'=1+1")
