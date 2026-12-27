import { z } from "zod";
import { activityCategory, normalizeGoals, nutritionGoalLabels, type MacroInput } from "./nutrition";

export const activityLabels = { sedentary: "Mostly seated", light: "Lightly active", moderate: "Moderately active", active: "Active most days", athlete: "Very active" } as const;
const goal = z.enum(Object.keys(nutritionGoalLabels) as [MacroInput["goal"], ...MacroInput["goal"][]]);
export const fitnessSchema = z.object({
  age: z.number().int().min(18).max(100).optional(),
  sex: z.enum(["male", "female", "other"]).optional(),
  heightCm: z.number().min(100).max(250).optional(),
  weightKg: z.number().min(30).max(300).optional(),
  goals: z.array(goal).min(1).max(8).optional(),
  activity: z.enum(["sedentary", "light", "moderate", "active", "athlete"]).optional(),
  goalWeightKg: z.number().min(30).max(300).optional(),
  goalWeeks: z.number().int().min(1).max(104).optional(),
  heightUnit: z.enum(["cm", "in"]).optional(),
  weightUnit: z.enum(["kg", "lb"]).optional(),
});
export type FitnessProfile = z.infer<typeof fitnessSchema>;
export const avatarBucket = "profile-photos";

export function readLegacyNutrition(userId: string) {
  try {
    const saved = JSON.parse(localStorage.getItem(`ai-gym:nutrition-profile:${userId}`) ?? "null");
    const form = saved?.form;
    if (!form) return null;
    const activity = form.energyMethod !== "mifflin" && form.palCategory
      ? ({ inactive: "sedentary", low_active: "light", active: "active", very_active: "athlete" } as const)[form.palCategory as NonNullable<MacroInput["palCategory"]>]
      : form.activity;
    // The previous calculator stored its starting examples before any interaction.
    const data = { ...form, age: form.age === 22 ? undefined : form.age,
      heightCm: form.heightCm === 175 ? undefined : form.heightCm, weightKg: form.weightKg === 70 ? undefined : form.weightKg,
      sex: form.sex === "male" ? undefined : form.sex, activity: activity === "moderate" ? undefined : activity,
      goals: normalizeGoals(form.goals ?? form.goal), heightUnit: saved.heightUnit, weightUnit: saved.weightUnit };
    const parsed = fitnessSchema.safeParse(data);
    if (!parsed.success) return null;
    if (parsed.data.goals?.length === 1 && parsed.data.goals[0] === "general_fitness") delete parsed.data.goals;
    return Object.values(parsed.data).some(value=>value!==undefined && value!=="cm" && value!=="kg") ? parsed.data : null;
  } catch { return null; }
}

export function calculatorProfile(current: MacroInput, fitness: FitnessProfile): MacroInput {
  return { ...current, age: fitness.age ?? 0, sex: fitness.sex ?? "other", heightCm: fitness.heightCm ?? 0,
    weightKg: fitness.weightKg ?? 0, goal: fitness.goals?.[0] ?? "general_fitness", goals: fitness.goals,
    activity: fitness.activity ?? "moderate", palCategory: fitness.activity ? activityCategory(fitness.activity) : undefined,
    goalWeightKg: fitness.goalWeightKg, goalWeeks: fitness.goalWeeks };
}
