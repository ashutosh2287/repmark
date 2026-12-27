export type MacroInput = {
  sex: "male" | "female" | "other";
  age: number;
  heightCm: number;
  weightKg: number;
  activity: "sedentary" | "light" | "moderate" | "active" | "athlete";
  goal: "fat_loss" | "muscle_gain" | "strength" | "general_fitness" | "weight_goal" | "maintain_weight" | "body_recomposition" | "endurance";
  goals?: NutritionGoal[];
  goalWeightKg?: number;
  goalWeeks?: number;
  energyMethod?: "dri2023" | "mifflin" | "known";
  palCategory?: "inactive" | "low_active" | "active" | "very_active";
  knownMaintenance?: number;
};

export type NutritionGoal = MacroInput["goal"];

export const nutritionGoalLabels: Record<NutritionGoal, string> = {
  muscle_gain: "Build muscle",
  fat_loss: "Lose body fat",
  weight_goal: "Reach a target weight",
  maintain_weight: "Maintain current weight",
  body_recomposition: "Body recomposition",
  strength: "Build strength",
  endurance: "Improve endurance",
  general_fitness: "General fitness",
};

export function normalizeGoals(value: unknown): NutritionGoal[] {
  const aliases: Record<string, NutritionGoal> = { "Get stronger": "strength", "Fat loss": "fat_loss" };
  const candidates = Array.isArray(value) ? value : [value];
  const selected = candidates.flatMap(candidate => {
    if (typeof candidate !== "string") return [];
    if (Object.hasOwn(nutritionGoalLabels, candidate)) return [candidate as NutritionGoal];
    if (Object.hasOwn(aliases, candidate)) return [aliases[candidate]];
    return (Object.keys(nutritionGoalLabels) as NutritionGoal[]).filter(goal => nutritionGoalLabels[goal] === candidate);
  });
  return selected.length ? [...new Set(selected)] : ["general_fitness"];
}

export function selectedNutritionGoals(input: MacroInput): NutritionGoal[] {
  return normalizeGoals(input.goals?.length ? input.goals : input.goal);
}

export function usesGoalWeight(goals: NutritionGoal | NutritionGoal[]) {
  return (Array.isArray(goals) ? goals : [goals]).some(goal => goal === "weight_goal" || goal === "muscle_gain" || goal === "fat_loss");
}

export function resolveEnergyGoal(input: MacroInput): { direction: "gain" | "lose" | "maintain"; explanation: string } {
  const goals = selectedNutritionGoals(input);
  if (usesGoalWeight(goals) && Number.isFinite(input.goalWeightKg)) {
    const difference = input.goalWeightKg! - input.weightKg;
    if (Math.abs(difference) < 0.1) return { direction: "maintain", explanation: "Your target weight is approximately your current weight." };
    return { direction: difference > 0 ? "gain" : "lose", explanation: "Your target weight determines the calorie direction; the other selected goals inform your macro targets." };
  }
  if (goals.includes("muscle_gain") && goals.includes("fat_loss")) return { direction: "maintain", explanation: "Building muscle and losing fat together uses a recomposition starting target at estimated maintenance." };
  if (goals.includes("maintain_weight") || goals.includes("body_recomposition")) return { direction: "maintain", explanation: "Your maintenance or recomposition goal uses estimated maintenance calories." };
  if (goals.includes("muscle_gain")) return { direction: "gain", explanation: "Your muscle-building goal uses a modest estimated calorie surplus." };
  if (goals.includes("fat_loss")) return { direction: "lose", explanation: "Your fat-loss goal uses a modest estimated calorie deficit." };
  return { direction: "maintain", explanation: "Your selected fitness and performance goals use estimated maintenance calories." };
}

export function weightDirection(input: MacroInput): "gain" | "lose" | "maintain" {
  return resolveEnergyGoal(input).direction;
}

export function activityCategory(activity: MacroInput["activity"]): NonNullable<MacroInput["palCategory"]> {
  return ({ sedentary: "inactive", light: "low_active", moderate: "low_active", active: "active", athlete: "very_active" } as const)[activity];
}

// National Academies Dietary Reference Intakes for Energy (2023), Tables S-2 and S-3.
// Each row contains intercept, age, height (cm), and weight (kg) coefficients.
const adult = {
  male: [[753.07,-10.83,6.50,14.10],[581.47,-10.83,8.30,14.94],[1004.82,-10.83,6.52,15.91],[-517.88,-10.83,15.61,19.11]],
  female: [[584.90,-7.01,5.72,11.71],[575.77,-7.01,6.60,12.14],[710.25,-7.01,6.54,12.34],[511.83,-7.01,9.07,12.56]],
};
const adolescent = {
  male: [[-447.51,3.68,13.01,13.15],[19.12,3.68,8.62,20.28],[-388.19,3.68,12.66,20.46],[-671.75,3.68,15.38,23.25]],
  female: [[55.59,-22.25,8.43,17.07],[-297.54,-22.25,12.77,14.73],[-189.55,-22.25,11.74,18.34],[-709.59,-22.25,18.22,14.25]],
};

export function estimateMaintenance(input: MacroInput) {
  const category = input.palCategory ?? activityCategory(input.activity);
  const index = ["inactive", "low_active", "active", "very_active"].indexOf(category);
  const table = input.age < 19 ? adolescent : adult;
  const estimate = (sex: "male" | "female") => {
    const [intercept, age, height, weight] = table[sex][index];
    return intercept + age * input.age + height * input.heightCm + weight * input.weightKg + (input.age < 19 ? 20 : 0);
  };
  return Math.round(input.sex === "other" ? (estimate("male") + estimate("female")) / 2 : estimate(input.sex));
}

export function calculateNutrition(input: MacroInput) {
  const sexConstant = input.sex === "male" ? 5 : input.sex === "female" ? -161 : -78;
  const resting = 10 * input.weightKg + 6.25 * input.heightCm - 5 * input.age + sexConstant;
  const multipliers = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, athlete: 1.9 };
  const category = input.palCategory ?? activityCategory(input.activity);
  const comparisonActivity = input.energyMethod === "mifflin" ? input.activity :
    ({ inactive: "sedentary", low_active: "light", active: "active", very_active: "athlete" } as const)[category];
  const mifflinMaintenance = Math.round(resting * multipliers[comparisonActivity]);
  const driMaintenance = estimateMaintenance(input);
  const method = input.age < 19 ? "dri2023" : input.energyMethod ?? "dri2023";
  const tdee = method === "known" ? Math.round(input.knownMaintenance ?? NaN) : method === "mifflin" ? mifflinMaintenance : driMaintenance;
  const goals = selectedNutritionGoals(input);
  const direction = input.age < 19 ? "maintain" : weightDirection(input);
  const resistance = goals.some(goal => ["muscle_gain","strength","body_recomposition"].includes(goal));
  const bmi = input.weightKg / (input.heightCm / 100) ** 2;
  const deficit = Math.min(500, tdee * (resistance || bmi < 25 ? 0.10 : 0.15));
  const surplus = Math.min(300, tdee * 0.08);
  const hasWeight = usesGoalWeight(goals) && Number.isFinite(input.goalWeightKg);
  const changeKg = hasWeight ? Math.abs(input.goalWeightKg! - input.weightKg) : undefined;
  const paceKgPerWeek = changeKg !== undefined && input.goalWeeks && input.goalWeeks > 0 ? changeKg / input.goalWeeks : undefined;
  // Conservative starting adjustment; review measured weight trend rather than assuming linear weight change.
  const adjustment = direction === "lose" ? -Math.round(deficit) : direction === "gain" ? Math.round(surplus) : 0;
  const targetCal = tdee + adjustment;
  const energy = Math.max(0, targetCal);
  const active = method === "mifflin" ? input.activity !== "sedentary" : category !== "inactive";
  const proteinPerKg = resistance ? 1.8 : direction === "lose" ? 1.4 : goals.includes("endurance") ? 1.6 : active ? 1.4 : 0.8;
  const proteinG = Math.max(0, Math.min(Math.round(Math.max(input.weightKg * proteinPerKg, energy * 0.10 / 4)), Math.floor(energy * 0.35 / 4)));
  const fatShare = Math.max(0.20, Math.min(resistance || goals.includes("endurance") ? 0.25 : 0.30, 0.55 - proteinG * 4 / energy));
  const fatsG = Math.round(energy * fatShare / 9);
  const carbsG = Math.max(0, Math.round((energy - proteinG * 4 - fatsG * 9) / 4));
  return {
    bmr: Math.round(resting), tdee, targetCal, proteinG, carbsG, fatsG,
    fiberG: Math.round(energy * 14 / 1000), method, driMaintenance, mifflinMaintenance, 
    paceKgPerWeek, goalMaintenance: hasWeight && method !== "known" ? (method === "mifflin"
      ? Math.round((resting + 10 * (input.goalWeightKg! - input.weightKg)) * multipliers[input.activity])
      : estimateMaintenance({ ...input, weightKg: input.goalWeightKg! })) : undefined,
  };
}

// Compatibility with existing callers of the original calculator.
export function mifflin(input: MacroInput) {
  return calculateNutrition({ ...input, energyMethod: input.energyMethod ?? "mifflin" });
}
