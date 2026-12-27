export type PlanParams = {
  daysPerWeek: 3 | 4 | 5 | 6;
  experience: "beginner" | "intermediate" | "advanced";
  goal: "fat_loss" | "muscle_gain" | "strength" | "general_fitness";
  equipment: string[];
};

export type DayBlock = {
  title: string;
  exercises: { name: string; sets: number; reps: string; restSec: number; notes?: string }[];
};
export type WeekPlan = { day: string; blocks: DayBlock[] };

export function generatePlan(p: PlanParams) {
  const split =
    p.daysPerWeek === 3
      ? ["Full", "Upper", "Lower"]
      : ["Upper", "Lower", "Push", "Pull", "Legs"].slice(0, p.daysPerWeek);

  const weeks = 4;
  const template: WeekPlan[] = split.map((s, i) => ({
    day: `Day ${i + 1} • ${s}`,
    blocks: [
      {
        title: "Warm-up",
        exercises: [
          { name: "Dynamic Mobility", sets: 1, reps: "8–10 moves", restSec: 30, notes: "Hips, T-spine, shoulders" },
        ],
      },
      {
        title: "Primary",
        exercises: [{ name: s.includes("Lower") ? "Back Squat" : "Bench Press", sets: 4, reps: "5–8", restSec: 120 }],
      },
      {
        title: "Secondary",
        exercises: [{ name: s.includes("Lower") ? "Romanian Deadlift" : "Barbell Row", sets: 3, reps: "8–10", restSec: 90 }],
      },
      { title: "Accessories", exercises: [{ name: "Plank", sets: 3, reps: "45–60s", restSec: 60 }] },
      { title: "Cooldown", exercises: [{ name: "Light Stretch", sets: 1, reps: "5 min", restSec: 0 }] },
    ],
  }));

  return { weeks, days: template };
}
