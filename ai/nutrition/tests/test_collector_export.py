"""The browser's form and download helpers must produce rows accepted by training preparation."""
import json
from pathlib import Path
import subprocess
import unittest

from ai.nutrition.prepare import derive, validate_day


class CollectorExportTest(unittest.TestCase):
    def test_two_four_week_periods_from_collector(self):
        script = """
import assert from 'node:assert/strict';
import {nutritionDay} from './src/lib/nutrition-day.ts';
import {serializeJsonl} from './src/lib/data-collection.ts';
const id = 'a'.repeat(32);
const input = {day:'0', age:'32', sex:'unspecified', height_cm:'175', weight_kg:'70',
  intake_kcal:'2200', steps:'7000', active_minutes:'40', resistance_minutes:'20', pal_category:'active'};
assert.throws(()=>nutritionDay(id,input,false,true));
assert.throws(()=>nutritionDay(id,input,true,false));
const rows = Array.from({length:56},(_,d)=>nutritionDay(id,{...input,day:String(d)},true,true));
process.stdout.write(serializeJsonl(rows));
"""
        output = subprocess.run(["node","--experimental-transform-types","--input-type=module","-e",script],
                                cwd=Path(__file__).resolve().parents[3],text=True,capture_output=True,check=True)
        rows = [validate_day(json.loads(line)) for line in output.stdout.splitlines()]
        self.assertEqual(derive(rows[:7]), ([], []))
        weekly, maintenance = derive(rows)
        self.assertEqual([w["target_weight_change_kg"] for w in weekly], [0]*4)
        self.assertEqual([m["target_stable_intake_kcal"] for m in maintenance], [2200]*2)
