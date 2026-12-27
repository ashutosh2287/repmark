import unittest
from ai.nutrition.training.train import choose_model,feature_vector,current_dri,require_approved_data_support


class NutritionBaselineTest(unittest.TestCase):
    def test_model_selection_on_synthetic_metrics(self):
        scores={"linear":{"mae":10,"rmse":15},"lightgbm":{"mae":8,"rmse":12},"xgboost":{"mae":7,"rmse":14}}
        self.assertEqual(choose_model(scores,.10),"lightgbm")
        self.assertEqual(choose_model(scores,.10,{"mae":7,"rmse":11}),"existing_baseline")
        self.assertEqual(choose_model({"linear":scores["linear"]},.10),"linear")

    def test_minimum_data_gate(self):
        with self.assertRaises(ValueError):
            require_approved_data_support({"approved_thresholds":{"minimum_data_requirements_approved":False}}, {})
        config={"approved_thresholds":{"minimum_data_requirements_approved":True},"approved_minimum_data":{"participants":100,"minimum_distinct_validation_and_test_participants_per_target":15,"minimum_validation_and_test_windows_per_target":30}}
        with self.assertRaises(ValueError):
            require_approved_data_support(config,{"data_support":{"participants":4,"participants_with_56_consecutive_days":4,"splits":{}}})

    def test_data_leakage_and_existing_formula(self):
        row={"age":22,"height_cm":165,"mean_weight_kg":63,"sex":"female","pal_category":"low_active",
             "mean_steps":7000,"mean_active_minutes":40,"mean_resistance_minutes":10,"mean_intake_kcal":9999,
             "target_stable_intake_kcal":8888,"participant_id":"synthetic"}
        vector=feature_vector(row,"maintenance")
        self.assertNotIn(9999,vector);self.assertNotIn(8888,vector)
        self.assertEqual(current_dri([row]),[2275])
