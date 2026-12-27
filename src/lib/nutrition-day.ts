/** Assemble a measured daily record in the schema consumed by ai/nutrition/prepare.py. */
export const nutritionDayFields = [
  ["day","Relative day (start at 0)"], ["age","Age"], ["height_cm","Height (cm)"],
  ["weight_kg","Measured weight (kg)"], ["intake_kcal","Actual food intake (kcal)"],
  ["steps","Measured steps"], ["active_minutes","Active minutes"], ["resistance_minutes","Resistance exercise minutes"]
] as const;

export type DailyInput = Record<(typeof nutritionDayFields)[number][0] | "sex" | "pal_category", string>;
export function nutritionDay(participant: string, form: DailyInput, eligible: boolean, complete: boolean) {
  if (!/^[a-f0-9]{32}$/.test(participant) || !eligible || !complete ||
      nutritionDayFields.some(([k]) => !form[k].trim() || !Number.isFinite(Number(form[k])))) {
    throw new Error("Complete measured fields and confirm eligibility and intake completeness.");
  }
  const values = Object.fromEntries(nutritionDayFields.map(([key]) => [key,Number(form[key])]));
  const ranges: Record<string,[number,number]> = {day:[0,3650],age:[18,100],height_cm:[100,250],
    weight_kg:[30,300],intake_kcal:[1,12000],steps:[0,100000],active_minutes:[0,1440],resistance_minutes:[0,1440]};
  if (Object.entries(values).some(([k,v]) => v<ranges[k][0] || v>ranges[k][1]) ||
      !Number.isInteger(values.day) || !Number.isInteger(values.age) || values.resistance_minutes>values.active_minutes ||
      !["male","female","unspecified"].includes(form.sex) ||
      !["inactive","low_active","active","very_active"].includes(form.pal_category)) {
    throw new Error("One or more values are outside the supported measurement ranges.");
  }
  return {...values, day:values.day, participant_id:participant, sex:form.sex, pal_category:form.pal_category,
    consent:true, personalization_eligible:true, intake_complete:true};
}
