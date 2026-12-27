"use client";

import { nutritionGoalLabels, type NutritionGoal } from "@/lib/nutrition";

const compactLabels: Record<NutritionGoal, string> = {
  muscle_gain: "Build muscle", fat_loss: "Lose fat", weight_goal: "Target weight", maintain_weight: "Maintain weight",
  body_recomposition: "Recomposition", strength: "Strength", endurance: "Endurance", general_fitness: "General fitness",
};

export default function GoalPicker({ value, onChange, disabled = false, label = "Fitness goals", compact = false }: {
  value: NutritionGoal[];
  onChange: (goals: NutritionGoal[]) => void;
  disabled?: boolean;
  label?: string;
  compact?: boolean;
}) {
  function toggle(goal: NutritionGoal) {
    if (value.includes(goal)) {
      const remaining = value.filter(item => item !== goal);
      onChange(remaining.length ? remaining : ["general_fitness"]);
    } else {
      onChange(value.length === 1 && value[0] === "general_fitness" ? [goal] : [...value, goal]);
    }
  }

  return <fieldset disabled={disabled} className={`gym-goal-picker min-w-0 ${compact ? "is-compact" : ""}`}>
    <legend className="text-sm font-semibold text-zinc-200">{label}</legend>
    <p className="text-xs text-zinc-400 mt-1 mb-3">Select one or more · {value.length} selected</p>
    <div className="gym-goal-options">
      {(Object.entries(nutritionGoalLabels) as [NutritionGoal,string][]).map(([goal, title]) => (
        <label key={goal} title={title} className={`gym-goal-choice ${value.includes(goal) ? "is-selected" : ""}`}>
          <input className="sr-only" type="checkbox" aria-label={title} checked={value.includes(goal)} onChange={() => toggle(goal)}/>
          <span className="gym-goal-check" aria-hidden="true">{value.includes(goal) ? "✓" : "+"}</span>
          <span>{compact ? compactLabels[goal] : title}</span>
        </label>
      ))}
    </div>
  </fieldset>;
}
