"use client";

import AnimatedSelect from "@/components/AnimatedSelect";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatedNumber, LoadingDots } from "@/components/MotionEffects";
import { useSession } from "@supabase/auth-helpers-react";
import { supabase } from "@/lib/supabase";
import { calculateNutrition, activityCategory, nutritionGoalLabels, selectedNutritionGoals, resolveEnergyGoal, usesGoalWeight, weightDirection, type MacroInput, type NutritionGoal } from "@/lib/nutrition";
import { FOODS } from "@/lib/food-data";
import { planMeals } from "@/lib/recipes";
import NutritionModelCheck from "@/components/NutritionModelCheck";
import GoalPicker from "@/components/GoalPicker";
import { useAccountProfile } from "@/components/AccountProfile";
import { activityLabels, calculatorProfile, fitnessSchema } from "@/lib/fitness-profile";

type Nutrition = ReturnType<typeof calculateNutrition>;
type MealPlan = ReturnType<typeof planMeals>;
type SavedPlan = { id: string; label: string | null; target_calories: number; created_at: string; veg_only: boolean; meals_count: number; plan: { inputs: MacroInput; nutrition: Nutrition; meals: MealPlan["items"]; totals: MealPlan["totals"]; calculationVersion?: number } };

const initial: MacroInput = { goal: "general_fitness", sex: "other", age: 0, heightCm: 0, weightKg: 0, activity: "moderate" };
const mealLabel = (meal: MealPlan["items"][number]) => { const tag = meal.tags.find(tag => ["breakfast", "lunch", "dinner", "snack"].includes(tag)); return tag ? tag[0].toUpperCase() + tag.slice(1) : "Meal"; };
const formatWeight = (kg: number, unit: "kg" | "lb") => Math.round((unit === "kg" ? kg : kg / 0.45359237) * 10) / 10;
const goalDescriptions: Record<MacroInput["goal"], string> = {
  muscle_gain: "Support resistance training and muscle development.",
  fat_loss: "Focus on reducing body fat while supporting training.",
  weight_goal: "Set a target body weight to guide weight gain, loss or maintenance.",
  maintain_weight: "Maintain your current weight and energy needs.",
  body_recomposition: "Focus on body composition while keeping calories near maintenance.",
  strength: "Support strength training and recovery.",
  endurance: "Fuel regular endurance and cardiovascular training.",
  general_fitness: "Support a balanced, active lifestyle.",
};

export default function NutritionPage() {
  const session = useSession();
  const {profile,setOpen,save:saveAccount} = useAccountProfile();
  const [form, setForm] = useState(initial);
  const [nutrition, setNutrition] = useState<Nutrition | null>(null);
  const [calculatedForm, setCalculatedForm] = useState<MacroInput | null>(null);
  const [calculationVersion, setCalculationVersion] = useState(5);
  const [plan, setPlan] = useState<MealPlan | null>(null);
  const [vegetarian, setVegetarian] = useState(false);
  const [mealCount, setMealCount] = useState(3);
  const [planPreferences, setPlanPreferences] = useState<{ vegetarian: boolean; mealCount: number } | null>(null);
  const [alternative, setAlternative] = useState(0);
  const openedDailyPlan=useRef<string|null>(null);
  const [saved, setSaved] = useState<SavedPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [editingInputs, setEditingInputs] = useState(false);
  const editingRef = useRef(false);
  const [inputVersion,setInputVersion] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [eaten, setEaten] = useState<number[]>([]);
  const [heightUnit, setHeightUnit] = useState<"cm" | "in">("cm");
  const [weightUnit, setWeightUnit] = useState<"kg" | "lb">("kg");
  const [loadedProfileUser, setLoadedProfileUser] = useState("");
  const userId = session?.user.id;
  const goals = selectedNutritionGoals(form);
  const calculatedGoals = calculatedForm ? selectedNutritionGoals(calculatedForm) : [];
  const goalAdjustment = nutrition ? nutrition.targetCal - nutrition.tdee : 0;
  const targetsStale = calculatedForm !== null && JSON.stringify(form) !== JSON.stringify(calculatedForm);
  const planStale = !!plan && (targetsStale || planPreferences?.vegetarian !== vegetarian || planPreferences?.mealCount !== mealCount);

  const loadSaved=useCallback(async()=>{
    if (!userId) return;
    setLoading(true);
    const { data, error } = await supabase.from("meal_plans").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(20);
    if (error) setError(error.message);
    else setSaved((data || []) as SavedPlan[]);
    setLoading(false);
  },[userId]);

  useEffect(() => { void loadSaved(); }, [loadSaved]);

  useEffect(() => {
    if (!userId) return;
    try {
      const stored = JSON.parse(localStorage.getItem(`ai-gym:nutrition-profile:${userId}`) || "null");
      if (stored?.form && Object.hasOwn(nutritionGoalLabels, stored.form.goal)) {
        setForm({ ...initial, ...stored.form, palCategory: stored.form.palCategory ?? activityCategory(stored.form.activity) });
        setHeightUnit(stored.heightUnit === "in" ? "in" : "cm");
        setWeightUnit(stored.weightUnit === "lb" ? "lb" : "kg");
      } else setForm(initial);
    } catch { setForm(initial); }
    setLoadedProfileUser(userId);
  }, [userId]);

  const fitness = profile?.fitness_profile;
  useEffect(()=>{
    if (!profile || editingRef.current) return;
    setInputVersion(profile.profile_version);
    if (!Object.keys(profile.fitness_profile).length) return;
    setForm(current=>calculatorProfile(current,profile.fitness_profile));
    setHeightUnit(profile.fitness_profile.heightUnit??"cm");
    setWeightUnit(profile.fitness_profile.weightUnit??"kg");
  },[profile]);

  async function saveNutritionProfile() {
    if (!profile || inputVersion===null || profile.profile_version!==inputVersion) return;
    const activity = form.energyMethod !== "mifflin" && form.palCategory
      ? {inactive:"sedentary",low_active:"light",active:"active",very_active:"athlete"} as const : null;
    const result=fitnessSchema.safeParse({age:form.age,sex:form.sex,heightCm:form.heightCm,weightKg:form.weightKg,goals,
      activity:activity ? activity[form.palCategory] : form.activity,goalWeightKg:form.goalWeightKg,goalWeeks:form.goalWeeks,heightUnit,weightUnit});
    if (!result.success || (goals.includes("weight_goal") && result.data.goalWeightKg===undefined)) {
      setError("Enter valid age, height, weight and any required target weight before saving to your profile."); return;
    }
    setSavingProfile(true);setError("");setMessage("");
    try { const next=await saveAccount(inputVersion,{fitness_profile:result.data});setInputVersion(next.profile_version);setMessage("Nutrition details saved to your profile."); }
    catch (error) { setError((error as Error).message); }
    finally { setSavingProfile(false); }
  }

  useEffect(() => {
    if (!userId || loadedProfileUser !== userId) return;
    try { localStorage.setItem(`ai-gym:nutrition-profile:${userId}`, JSON.stringify({ form, heightUnit, weightUnit })); } catch { /* Saved meal plans still retain the profile. */ }
  }, [userId, loadedProfileUser, form, heightUnit, weightUnit]);

  function changeGoals(goals: NutritionGoal[]) {
    setForm(current => {
      const keepsTarget = usesGoalWeight(goals);
      return { ...current, goal: goals[0], goals, goalWeightKg: keepsTarget ? current.goalWeightKg : undefined, goalWeeks: keepsTarget ? current.goalWeeks : undefined };
    });
  }

  const date = new Date().toLocaleDateString("en-CA");
  const trackingKey = plan && userId ? `ai-gym:nutrition:${userId}:${date}:${JSON.stringify(plan.items)}` : "";
  useEffect(() => {
    if (!trackingKey) { setEaten([]); return; }
    try { setEaten(JSON.parse(localStorage.getItem(trackingKey) || "[]")); } catch { setEaten([]); }
  }, [trackingKey]);

  function toggleMeal(index: number) {
    const next = eaten.includes(index) ? eaten.filter(value => value !== index) : [...eaten, index];
    setEaten(next);
    if (trackingKey) localStorage.setItem(trackingKey, JSON.stringify(next));
  }

  function calculate(event: React.FormEvent) {
    event.preventDefault();
    setError(""); setMessage("");
    const target = form.goalWeightKg;
    if (goals.includes("weight_goal") && !Number.isFinite(target)) {
      setError("Enter the target weight you want to reach."); return;
    }
    if (usesGoalWeight(goals) && target !== undefined && (!Number.isFinite(target) || target < 30 || target > 300)) {
      setError("Enter a valid target weight in the supported range."); return;
    }
    if (target !== undefined && !goals.some(goal => ["weight_goal", "body_recomposition", "maintain_weight"].includes(goal)) && !(goals.includes("muscle_gain") && goals.includes("fat_loss")) && ((goals.includes("muscle_gain") && target < form.weightKg - 0.1) || (goals.includes("fat_loss") && target > form.weightKg + 0.1))) {
      setError("Choose a target weight that matches your goal, or select Reach a target weight."); return;
    }
    if (weightDirection(form) === "lose" && form.age >= 19 && Math.min(form.weightKg, target ?? form.weightKg) / (form.heightCm / 100) ** 2 < 18.5) {
      setError("That weight is below the supported range for automatic weight-loss planning. Review the goal with a qualified nutrition professional."); return;
    }
    if (form.age < 19 && weightDirection(form) !== "maintain") {
      setError("At age 18, the growth-inclusive energy equations support maintenance planning. Discuss weight changes with a qualified nutrition professional."); return;
    }
    if (form.energyMethod === "known" && form.age >= 19 && (!Number.isFinite(form.knownMaintenance) || form.knownMaintenance! < 1000 || form.knownMaintenance! > 12000)) {
      setError("Enter your established daily maintenance calories (1000–12000 kcal)."); return;
    }
    setPlan(null);
    const result = calculateNutrition(form);
    if (!Number.isFinite(result.targetCal) || result.targetCal < 1000) {
      setNutrition(null); setCalculatedForm(null);
      setError("This estimate is too low for automatic meal planning. Review your inputs or seek individualized nutrition advice.");
      return;
    }
    setCalculatedForm({ ...form });
    setCalculationVersion(5);
    setNutrition(result);
    setAlternative(0);
  }

  function generatePlan(nextAlternative = 0) {
    if (!nutrition || targetsStale) return;
    setError(""); setMessage("");
    try {
      const next = planMeals(nutrition.targetCal, { vegOnly: vegetarian, maxMeals: mealCount, targets: nutrition, alternative: nextAlternative });
      if (nextAlternative > 0 && JSON.stringify(next.items) === JSON.stringify(plan?.items)) {
        setMessage("No different combination was found close to these targets in the current recipe collection.");
      }
      setPlan(next);
      setPlanPreferences({ vegetarian, mealCount });
      setAlternative(nextAlternative);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not generate a meal plan.");
    }
  }

  async function save() {
    if (!userId || !nutrition || !plan || !calculatedForm || !planPreferences || planStale || saving) return;
    setSaving(true); setError(""); setMessage("");
    const { error } = await supabase.from("meal_plans").insert({
      user_id: userId, target_calories: nutrition.targetCal, protein_g: nutrition.proteinG, carbs_g: nutrition.carbsG, fats_g: nutrition.fatsG, veg_only: planPreferences.vegetarian, meals_count: planPreferences.mealCount,
      label: `${selectedNutritionGoals(calculatedForm).map(goal => nutritionGoalLabels[goal]).join(" + ")} · ${nutrition.targetCal} kcal · ${planPreferences.mealCount} meals`,
      plan: { inputs: calculatedForm, nutrition, meals: plan.items, totals: plan.totals, calculationVersion },
    });
    if (error) setError(error.message);
    else { setMessage("Meal plan saved."); await loadSaved(); }
    setSaving(false);
  }

  function restore(item: SavedPlan) {
    setForm(item.plan.inputs);
    setCalculatedForm(item.plan.inputs);
    setCalculationVersion(item.plan.calculationVersion || 1);
    setNutrition(item.plan.nutrition);
    setPlan({ items: item.plan.meals, totals: item.plan.totals });
    setVegetarian(item.veg_only); setMealCount(item.meals_count);
    setPlanPreferences({ vegetarian: item.veg_only, mealCount: item.meals_count });
    setAlternative(0);
    setMessage("Saved plan loaded."); setError("");
  }

  useEffect(()=>{
    if(!userId || loadedProfileUser!==userId || loading || !profile || openedDailyPlan.current===userId+date)return;
    openedDailyPlan.current=userId+date;
    if(editingRef.current || nutrition || plan)return;
    const item=saved.find(row=>new Date(row.created_at).toLocaleDateString("en-CA")===date);
    if(!item?.plan?.inputs || !item.plan.nutrition || !Array.isArray(item.plan.meals))return;
    setCalculatedForm(item.plan.inputs);
    setCalculationVersion(item.plan.calculationVersion || 1);
    setNutrition(item.plan.nutrition);
    setPlan({items:item.plan.meals,totals:item.plan.totals});
    setVegetarian(item.veg_only);setMealCount(item.meals_count);
    setPlanPreferences({vegetarian:item.veg_only,mealCount:item.meals_count});
  },[userId,loadedProfileUser,loading,profile,date,saved,nutrition,plan]);

  async function remove(item: SavedPlan) {
    if (!window.confirm("Delete this saved meal plan?")) return;
    const { error } = await supabase.from("meal_plans").delete().eq("id", item.id).eq("user_id", userId!);
    if (error) setError(error.message);
    else setSaved(items => items.filter(value => value.id !== item.id));
  }

  async function download() {
    if (!nutrition || !plan) return;
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF();
    pdf.setFontSize(22); pdf.text("Repmark | Meal plan", 15, 22);
    pdf.setFontSize(12);
    const goalLabel = calculatedForm ? calculatedGoals.map(goal => nutritionGoalLabels[goal]).join(", ") : "Fitness";
    const weightGoal = calculatedForm?.goalWeightKg !== undefined ? ` | Target: ${formatWeight(calculatedForm.goalWeightKg, weightUnit)} ${weightUnit}` : "";
    const goalLines = pdf.splitTextToSize(`Goals: ${goalLabel}${weightGoal}`, 175);
    pdf.text(goalLines, 15, 33);
    const summaryY = 33 + goalLines.length * 6 + 4;
    pdf.text(`Daily target: ${nutrition.targetCal} kcal | P ${nutrition.proteinG}g | C ${nutrition.carbsG}g | F ${nutrition.fatsG}g`, 15, summaryY);
    pdf.text(`Planned: ${plan.totals.kcal} kcal | P ${plan.totals.protein}g | C ${plan.totals.carbs}g | F ${plan.totals.fats}g`, 15, summaryY + 8);
    let y = summaryY + 21;
    plan.items.forEach(meal => {
      if (y > 235) { pdf.addPage(); y = 20; }
      pdf.setFontSize(13);
      const lines = pdf.splitTextToSize(`${mealLabel(meal)}: ${meal.name}`, 175);
      pdf.text(lines, 15, y); y += lines.length * 7;
      pdf.setFontSize(11); pdf.text(`${meal.kcal} kcal | Protein ${meal.protein}g | Carbs ${meal.carbs}g | Fat ${meal.fats}g`, 15, y); y += 8;
      for (const ingredient of meal.ingredients ?? []) {
        const ingredientLines = pdf.splitTextToSize(FOODS[ingredient.food].label + " - " + ingredient.grams + " g", 175);
        if (y + ingredientLines.length * 5 > 275) { pdf.addPage(); y = 20; }
        pdf.text(ingredientLines, 15, y); y += ingredientLines.length * 5;
      }
      y += 8;
    });
    if (y > 270) { pdf.addPage(); y = 20; }
    pdf.setFontSize(10); pdf.text("Recipe nutrition and serving amounts are approximate.", 15, y);
    pdf.save("repmark-meal-plan.pdf");
  }

  const consumed = plan?.items.filter((_, index) => eaten.includes(index)).reduce((sum, item) => sum + item.kcal, 0) || 0;
  return <div className="space-y-6">
    <div><h1 className="gym-title">Nutrition</h1><p className="gym-subtitle">Set your daily targets and plan meals around your training goals.</p></div>
    {process.env.NODE_ENV === "development" && <NutritionModelCheck/>}
    {error && <div className="gym-error" role="alert">{error}</div>}{message && <div role="status" className="gym-card !border-emerald-700 text-emerald-300">{message}</div>}
    <div className="gym-nutrition-layout" data-calculated={!!nutrition}>
    {plan && nutrition && <section className="gym-card gym-nutrition-plan">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2>Today&apos;s meal plan</h2><p className="gym-subtitle">Suggested meal portions and estimated nutritional values</p></div>
        <div className="flex flex-wrap gap-2"><button className="gym-secondary" onClick={()=>void download().catch(()=>setError("Could not export the meal plan. Try again."))}>Export PDF</button><button className="gym-primary" disabled={saving || planStale} aria-busy={saving} onClick={save}>{saving?"Saving…":"Save plan"}</button></div>
      </div>
      {planStale && <p role="status" className="text-orange-300 text-sm mt-4">Your inputs or meal preferences changed. Generate a new plan to save it with those settings.</p>}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mt-5">
        {[
          ["Calories",nutrition.targetCal,plan.totals.kcal,"kcal"],
          ["Protein",nutrition.proteinG,plan.totals.protein,"g"],
          ["Carbs",nutrition.carbsG,plan.totals.carbs,"g"],
          ["Fat",nutrition.fatsG,plan.totals.fats,"g"],
        ].map(([label,target,actual,unit])=>{
          const delta = Math.round((Number(actual) - Number(target))*10)/10;
          const near = Math.abs(delta) <= Math.max(1, Number(target)*.1);
          return <div key={label} className="rounded-lg bg-zinc-900 border border-zinc-800 p-3"><p className="text-xs text-zinc-400">{label}</p><p className="text-xl font-bold mt-1">{actual}<span className="text-xs font-normal text-zinc-400"> / {target} {unit}</span></p><p className={`text-xs mt-1 ${near?"text-emerald-300":"text-orange-300"}`}>{delta===0?"Target matched":`${Math.abs(delta)} ${unit} ${delta>0?"above":"below"} target`}</p><div className="gym-macro-track"><div className="gym-progress-fill h-full rounded-full" style={{width:Math.min(100,Number(actual)/Math.max(1,Number(target))*100)+"%",background:near?"#34d399":"#f97316"}}/></div></div>;
        })}
      </div>
      <div className="mt-5 flex justify-between text-sm"><span>Calories marked eaten</span><span className="text-orange-300"><AnimatedNumber value={consumed}/> / {nutrition.targetCal} kcal</span></div>
      <div className="h-2 bg-zinc-800 rounded-full mt-2"><div className="gym-progress-fill h-full rounded-full bg-orange-500" style={{width:Math.min(100,consumed/Math.max(1,nutrition.targetCal)*100)+"%"}}/></div>
      <div className="grid sm:grid-cols-2 gap-3 mt-5">{plan.items.map((meal,index)=><div key={index} className={`gym-meal-card rounded-xl border border-zinc-700 p-4 ${eaten.includes(index)?"is-eaten":""}`}><div className="flex justify-between gap-2"><span className="text-xs font-semibold text-orange-400">{mealLabel(meal)}</span><span className="text-sm text-zinc-300">{meal.kcal} kcal</span></div><h3 className="font-bold mt-2">{meal.name}</h3><p className="text-xs text-zinc-400 mt-2">P {meal.protein}g · C {meal.carbs}g · F {meal.fats}g</p>{meal.ingredients && <details className="mt-3 text-xs text-zinc-400"><summary className="cursor-pointer text-zinc-200">Ingredient weights · {meal.fiber}g fiber</summary><ul className="mt-2 space-y-1">{meal.ingredients.map(({food,grams})=><li key={food}><a href={"https://fdc.nal.usda.gov/food-details/"+FOODS[food].fdcId+"/nutrients"} target="_blank" rel="noreferrer" className="underline">{FOODS[food].label}</a> · {grams} g</li>)}</ul></details>}<label className="flex items-center gap-2 text-sm mt-4"><input type="checkbox" checked={eaten.includes(index)} onChange={()=>toggleMeal(index)}/> Mark as eaten</label></div>)}</div>
      <p className="mt-4 text-xs text-zinc-500">{typeof plan.totals.fiber === "number" && <>Planned fiber: {plan.totals.fiber} g{nutrition.fiberG ? " / "+nutrition.fiberG+" g target" : ""}. </>}Ingredient reference: <a href="https://fdc.nal.usda.gov/download-datasets/" className="underline" target="_blank" rel="noreferrer">USDA FoodData Central</a>. Values vary by brand, preparation and portion size.</p>
    </section>}
      <section className="gym-card gym-nutrition-inputs">
        <h2>Your nutrition profile</h2>
        {fitness && Object.keys(fitness).length ? <p className="gym-subtitle">{[fitness.age && `Age ${fitness.age}`, fitness.sex && (fitness.sex==="other"?"Unspecified sex for calculation":fitness.sex==="male"?"Male":"Female"), fitness.heightCm && `${Math.round(heightUnit==="in"?fitness.heightCm/2.54:fitness.heightCm)} ${heightUnit}`, fitness.weightKg && `${formatWeight(fitness.weightKg,weightUnit)} ${weightUnit}`, fitness.activity && activityLabels[fitness.activity]].filter(Boolean).join(" · ")}{fitness.goals?.length ? <><br/>{fitness.goals.map(goal=>nutritionGoalLabels[goal]).join(", ")}{fitness.goalWeightKg && ` · Target ${formatWeight(fitness.goalWeightKg,weightUnit)} ${weightUnit}`}{fitness.goalWeeks && ` in ${fitness.goalWeeks} weeks`}</> : null}</p> : <p className="gym-subtitle">Set up your age, height, weight, activity level and goals to calculate daily targets.</p>}
        <div className="gym-inline-actions"><button type="button" className="gym-primary" aria-expanded={editingInputs} aria-controls="nutrition-inputs" onClick={()=>{editingRef.current=!editingInputs;setEditingInputs(!editingInputs);}}>{editingInputs?"Hide inputs":nutrition?"Edit calculation":"Set up targets"}</button>
          <button type="button" className="gym-secondary" onClick={()=>setOpen(true,"Body details")}>Edit profile</button></div>
        {profile && profile.profile_version!==inputVersion && <div className="mt-4"><p className="gym-subtitle" role="status">Your saved profile has newer details.</p><button type="button" className="gym-secondary mt-2" onClick={()=>{
          setForm(current=>calculatorProfile(current,profile.fitness_profile));setInputVersion(profile.profile_version);
          setHeightUnit(profile.fitness_profile.heightUnit??"cm");setWeightUnit(profile.fitness_profile.weightUnit??"kg");setError("");
        }}>Load saved details</button></div>}
        <form id="nutrition-inputs" hidden={!editingInputs} onSubmit={calculate} className="space-y-4 mt-5">
        <div className="rounded-xl border border-orange-500/25 bg-orange-500/5 p-4 space-y-3">
          <GoalPicker label="What are your goals?" value={goals} onChange={changeGoals}/>
          <p className="text-xs leading-relaxed text-zinc-400">{goals.length === 1 ? goalDescriptions[goals[0]] : "Your selected goals combine into one daily calorie and macro target."}</p>
          {usesGoalWeight(goals) && <div className="gym-feedback-enter space-y-3">
            <label className="gym-field">Target weight ({weightUnit}){!goals.includes("weight_goal") && <span className="text-xs font-normal text-zinc-400">Optional</span>}<input type="number" step="any" min={weightUnit === "kg" ? 30 : 66} max={weightUnit === "kg" ? 300 : 662} required={goals.includes("weight_goal")} placeholder={weightUnit === "kg" ? "e.g. 75" : "e.g. 165"} value={form.goalWeightKg === undefined ? "" : formatWeight(form.goalWeightKg, weightUnit)} onChange={event => setForm(current => ({...current, goalWeightKg: event.target.value === "" ? undefined : Number(event.target.value) * (weightUnit === "kg" ? 1 : 0.45359237), goalWeeks: event.target.value === "" ? undefined : current.goalWeeks}))}/></label>
            <label className="gym-field">Target timeframe (optional)<AnimatedSelect label="Target timeframe (optional)" value={form.goalWeeks ?? ""} disabled={form.goalWeightKg === undefined} onValueChange={selectedValue => setForm(current => ({ ...current, goalWeeks: selectedValue ? Number(selectedValue) : undefined }))}><option value="">No specific deadline</option>{[...new Set([4,8,12,16,24,52,...(form.goalWeeks?[form.goalWeeks]:[])])].sort((a,b)=>a-b).map(weeks=><option key={weeks} value={weeks}>{weeks} weeks</option>)}</AnimatedSelect></label>
            {form.goalWeightKg !== undefined && Number.isFinite(form.goalWeightKg) && <div className="rounded-lg bg-zinc-900/80 p-3 flex items-center justify-between gap-3 text-sm"><div><p className="text-xs text-zinc-400">Current weight</p><p className="font-semibold">{formatWeight(form.weightKg,weightUnit)} {weightUnit}</p></div><span aria-hidden="true" className="text-orange-400">→</span><div className="text-right"><p className="text-xs text-zinc-400">Target weight</p><p className="font-semibold text-orange-300">{formatWeight(form.goalWeightKg,weightUnit)} {weightUnit}</p></div></div>}
          </div>}
        </div>
        <div className="gym-nutrition-fields grid grid-cols-2 gap-3"><label className="gym-field">Age<input type="number" min="18" max="100" required value={form.age||""} onChange={e => setForm({...form,age:Number(e.target.value)})}/></label><label className="gym-field">Sex (calculation)<AnimatedSelect label="Sex (calculation)" value={form.sex} onValueChange={selectedValue =>setForm({...form,sex:selectedValue as MacroInput["sex"]})}><option value="male">Male</option><option value="female">Female</option><option value="other">Unspecified (midpoint estimate)</option></AnimatedSelect></label></div>
        <div className="gym-nutrition-fields grid grid-cols-2 gap-3"><label className="gym-field">Height ({heightUnit})<input type="number" required min={heightUnit==="cm"?100:39} max={heightUnit==="cm"?250:99} step="any" value={form.heightCm?Math.round((heightUnit==="cm"?form.heightCm:form.heightCm/2.54)*10)/10:""} onChange={e=>setForm({...form,heightCm:Number(e.target.value)*(heightUnit==="cm"?1:2.54)})}/></label><label className="gym-field">Height unit<AnimatedSelect label="Height unit" value={heightUnit} onValueChange={selectedValue =>setHeightUnit(selectedValue as "cm"|"in")}><option value="cm">Centimeters</option><option value="in">Inches</option></AnimatedSelect></label></div>
        <div className="gym-nutrition-fields grid grid-cols-2 gap-3"><label className="gym-field">Current weight ({weightUnit})<input type="number" required min={weightUnit==="kg"?30:66} max={weightUnit==="kg"?300:662} step="any" value={form.weightKg?formatWeight(form.weightKg,weightUnit):""} onChange={e=>setForm({...form,weightKg:Number(e.target.value)*(weightUnit==="kg"?1:0.45359237)})}/></label><label className="gym-field">Weight unit<AnimatedSelect label="Weight unit" value={weightUnit} onValueChange={selectedValue =>setWeightUnit(selectedValue as "kg"|"lb")}><option value="kg">Kilograms</option><option value="lb">Pounds</option></AnimatedSelect></label></div>
        <label className="gym-field">Maintenance calculation<AnimatedSelect label="Maintenance calculation" value={form.energyMethod ?? "dri2023"} onValueChange={selectedValue =>setForm({...form,energyMethod:selectedValue as MacroInput["energyMethod"]})}><option value="dri2023">2023 National Academies (recommended)</option><option value="mifflin">Mifflin–St Jeor + activity multiplier</option><option value="known">My established maintenance calories</option></AnimatedSelect></label>
        {form.energyMethod === "known" && <label className="gym-field">Established daily maintenance (kcal)<input type="number" min="1000" max="12000" value={form.knownMaintenance ?? ""} onChange={e=>setForm({...form,knownMaintenance:e.target.value ? Number(e.target.value) : undefined})}/><span className="text-xs text-zinc-400">Use average intake while your weight was stable over several weeks, or a professionally measured estimate.</span></label>}
        {form.energyMethod !== "mifflin" && <label className="gym-field">Whole-day activity<AnimatedSelect label="Whole-day activity" value={form.palCategory ?? activityCategory(form.activity)} onValueChange={selectedValue =>setForm({...form,palCategory:selectedValue as MacroInput["palCategory"]})}><option value="inactive">Inactive · mostly seated, normal daily tasks</option><option value="low_active">Low active · daily walking and some exercise</option><option value="active">Active · sustained daily movement and training</option><option value="very_active">Very active · strenuous work or training most days</option></AnimatedSelect><span className="text-xs text-zinc-400">Choose based on your entire day, including work, walking and training.</span></label>}
        {form.energyMethod === "mifflin" && <label className="gym-field">Activity level<AnimatedSelect label="Activity level" value={form.activity} onValueChange={selectedValue =>setForm({...form,activity:selectedValue as MacroInput["activity"],palCategory:activityCategory(selectedValue as MacroInput["activity"])})}><option value="sedentary">Sedentary · mostly sitting</option><option value="light">Light · some activity</option><option value="moderate">Moderate · regular exercise</option><option value="active">Active · frequent training</option><option value="athlete">Very active · intensive training</option></AnimatedSelect></label>}
        <button className="gym-primary w-full">Calculate targets</button>
        <button type="button" className="gym-secondary w-full" disabled={!profile || savingProfile || profile.profile_version!==inputVersion} onClick={()=>void saveNutritionProfile()}>{savingProfile?"Saving…":"Save inputs to profile"}</button>
      </form>
      </section>
        <section className="gym-card gym-nutrition-targets">
          <h2>Daily targets</h2>
          {nutrition ? <>
            <p className="text-xs mt-3 text-zinc-400">Estimated daily energy target · {calculationVersion < 5 ? "Saved calculation" : nutrition.method === "known" ? "Established maintenance" : nutrition.method === "mifflin" ? "Mifflin–St Jeor" : "2023 DRI"}</p>
            <p className="gym-metric text-orange-400 mt-2"><AnimatedNumber value={nutrition.targetCal}/> <span className="text-lg text-zinc-400">kcal</span></p>
            <div className="grid grid-cols-2 gap-2 mt-4">
              <div className="bg-zinc-900 rounded-lg p-3"><p className="text-xs text-zinc-400">Resting energy</p><p className="font-bold">{nutrition.bmr} kcal</p></div>
              <div className="bg-zinc-900 rounded-lg p-3"><p className="text-xs text-zinc-400">Activity &amp; daily energy</p><p className="font-bold">{nutrition.tdee - nutrition.bmr >= 0 ? "+" : ""}{nutrition.tdee - nutrition.bmr} kcal</p><p className="text-[11px] text-zinc-500 mt-1">Estimate above resting energy</p></div>
              <div className="bg-zinc-900 rounded-lg p-3"><p className="text-xs text-zinc-400">Maintenance</p><p className="font-bold">{nutrition.tdee} kcal</p></div>
              <div className="bg-zinc-900 rounded-lg p-3"><p className="text-xs text-zinc-400">{goalAdjustment > 0 ? "Calorie surplus" : goalAdjustment < 0 ? "Calorie deficit" : "Goal adjustment"}</p><p className="font-bold text-orange-300">{goalAdjustment > 0 ? "+" : ""}{goalAdjustment} kcal</p></div>
            </div>
            {calculationVersion >= 5 && <div className="grid grid-cols-2 gap-2 mt-3 text-xs text-zinc-400"><div className="bg-zinc-900 rounded-lg p-3">2023 DRI estimate<p className="font-bold text-zinc-200">{nutrition.driMaintenance} kcal</p></div><div className="bg-zinc-900 rounded-lg p-3">Mifflin comparison<p className="font-bold text-zinc-200">{nutrition.mifflinMaintenance} kcal</p></div>{nutrition.goalMaintenance !== undefined && <div className="bg-zinc-900 rounded-lg p-3 col-span-2">Estimated maintenance at target weight<p className="font-bold text-zinc-200">{nutrition.goalMaintenance} kcal</p></div>}</div>}
            <div className="rounded-lg border border-zinc-700 p-3 mt-3"><p className="text-xs text-zinc-400">Daily target breakdown</p><div className="mt-2 flex flex-wrap items-center gap-2 text-sm"><span className="font-semibold">{nutrition.bmr}</span><span className="text-zinc-500">+</span><span className="font-semibold">{nutrition.tdee - nutrition.bmr}</span><span className="text-zinc-500">{goalAdjustment < 0 ? "−" : "+"}</span><span className="font-semibold">{Math.abs(goalAdjustment)}</span><span className="text-zinc-500">=</span><span className="font-bold text-orange-300">{nutrition.targetCal} kcal</span></div></div>
            {calculatedForm && <section className="mt-4 rounded-lg border border-orange-500/25 bg-orange-500/5 p-3">
              <p className="text-xs text-zinc-400">Your calculated goals</p><div className="mt-2 flex flex-wrap gap-1.5">{calculatedGoals.map(goal => <span key={goal} className="rounded-md bg-orange-500/10 border border-orange-500/25 px-2 py-1 text-xs font-semibold text-orange-300">{nutritionGoalLabels[goal]}</span>)}</div>
              <p className="mt-3 text-xs text-zinc-400">{calculationVersion >= 4 ? resolveEnergyGoal(calculatedForm).explanation : "This plan uses the calorie adjustment recorded when it was saved."}</p>
              {calculatedForm.goalWeightKg !== undefined && <>
                <div className="grid grid-cols-3 gap-2 mt-3 text-sm"><div><p className="text-xs text-zinc-400">Current</p><p className="font-semibold">{formatWeight(calculatedForm.weightKg,weightUnit)} {weightUnit}</p></div><div><p className="text-xs text-zinc-400">Target</p><p className="font-semibold">{formatWeight(calculatedForm.goalWeightKg,weightUnit)} {weightUnit}</p></div><div><p className="text-xs text-zinc-400">Change needed</p><p className="font-semibold">{formatWeight(Math.abs(calculatedForm.goalWeightKg-calculatedForm.weightKg),weightUnit)} {weightUnit} {weightDirection(calculatedForm) === "gain" ? "gain" : weightDirection(calculatedForm) === "lose" ? "loss" : ""}</p></div></div>
                {calculatedForm.goalWeeks && <p className="mt-3 text-xs text-zinc-400">Preferred timeframe: {calculatedForm.goalWeeks} weeks. {nutrition.paceKgPerWeek !== undefined && <>Requested pace: {formatWeight(nutrition.paceKgPerWeek,weightUnit)} {weightUnit}/week. </>}Review your weight trend and adjust gradually. The timeframe is a preference, and the calorie target is a conservative starting estimate.</p>}
              </>}
            </section>}
            <div className="grid grid-cols-3 gap-2 mt-5">
              {[["Protein",nutrition.proteinG],["Carbs",nutrition.carbsG],["Fat",nutrition.fatsG]].map(([label,value])=><div key={label} className="bg-zinc-900 rounded-lg p-3"><p className="text-xs text-zinc-400">{label}</p><p className="text-xl font-bold"><AnimatedNumber value={Number(value)}/>g</p><p className="text-xs text-zinc-400 mt-1">{Number(value)*(label==="Fat"?9:4)} kcal</p><div className="gym-macro-track" title={label + " share of target energy"}><div className="gym-macro-fill gym-progress-fill" style={{width: Math.min(100,Number(value)*(label==="Fat"?9:4)/Math.max(1,nutrition.targetCal)*100)+"%"}}/></div></div>)}
            </div>
            {calculationVersion >= 5 && <p className="text-sm mt-3 text-zinc-300">Daily fiber target <strong className="text-orange-300">{nutrition.fiberG} g</strong></p>}
            <p className="text-xs text-zinc-500 mt-2">Energy from rounded macros: {nutrition.proteinG * 4 + nutrition.carbsG * 4 + nutrition.fatsG * 9} kcal.</p>
            <details className="mt-5 text-sm text-zinc-400 rounded-lg border border-zinc-700 p-3">
              <summary className="cursor-pointer font-semibold text-zinc-200">How these targets are calculated</summary>
              <ol className="mt-3 space-y-2 list-decimal pl-5">
                <li>Resting energy is estimated from age, height, weight and the Mifflin–St Jeor calculation basis.</li>
                <li>{calculationVersion < 5 || nutrition.method === "mifflin" ? "Maintenance energy applies an activity multiplier to resting energy." : nutrition.method === "known" ? "Maintenance uses your established calorie intake." : "Maintenance uses 2023 National Academies equations derived from measured total energy expenditure."}</li>
                <li>The calorie goal is adjusted for fat loss, muscle gain or maintenance.</li>
                <li>{calculationVersion === 1 ? "This saved plan uses the earlier fixed protein and fat targets. Recalculate to apply the updated goal-based method." : calculationVersion < 5 ? "Protein is goal-based, fat is approximately 25% of energy, and carbohydrates fill the remainder." : "Protein depends on goals and activity, fat generally supplies 20–30% of energy, carbohydrates fill the remainder, and fiber targets 14 g per 1000 kcal."}</li>
              </ol>
              {calculatedForm?.sex === "other" && <p className="mt-3">{calculationVersion === 1 ? "This earlier saved estimate used the female equation. Recalculate to use the midpoint." : "The calculation uses the midpoint of the two published equations as a rough estimate."}</p>}
              <p className="mt-3 text-xs">These are starting estimates for adults, based on <a className="!text-orange-400 underline" href="https://pubmed.ncbi.nlm.nih.gov/2305711/" target="_blank" rel="noreferrer">Mifflin–St Jeor</a> and <a className="!text-orange-400 underline" href="https://pubmed.ncbi.nlm.nih.gov/28642676/" target="_blank" rel="noreferrer">sports nutrition research</a>. Individual needs vary by hundreds of calories. Review the <a className="!text-orange-400 underline" href="https://doi.org/10.17226/26818" target="_blank" rel="noreferrer">2023 energy reference</a> and <a className="!text-orange-400 underline" href="https://www.niddk.nih.gov/bwp" target="_blank" rel="noreferrer">NIH weight planner</a>.</p>
            </details>
            {targetsStale && <p className="mt-3 text-sm text-orange-300" role="status">Your profile changed. Calculate targets again before planning meals.</p>}
          </> : <p className="text-zinc-400 mt-5">Calculate your profile to see estimated calorie and macro targets.</p>}
        </section>
        <section className="gym-card gym-nutrition-meals space-y-4">
          <details className="gym-disclosure"><summary>Meal preferences</summary><div className="grid gap-3 pt-3">
          <label className="gym-field">Meals per day<AnimatedSelect label="Meals per day" value={mealCount} onValueChange={selectedValue =>setMealCount(Number(selectedValue))}><option value={2}>2 meals</option><option value={3}>3 meals</option><option value={4}>4 meals</option></AnimatedSelect></label>
          <label className="flex gap-2 items-center text-sm text-zinc-300"><input type="checkbox" checked={vegetarian} onChange={e=>setVegetarian(e.target.checked)}/> Vegetarian only</label>
          <p className="text-xs text-zinc-400">The planner uses gram-based USDA food data and balances calories, macros and fiber using adjustable portions.</p></div></details>
          <button className="gym-primary w-full" disabled={!nutrition || targetsStale} onClick={()=>generatePlan()}>Generate meal plan</button>
          {plan && !planStale && <button className="gym-secondary w-full" onClick={()=>generatePlan(alternative+1)}>Try another meal combination</button>}
        </section>
    </div>
    <section className="gym-card"><h2>Saved meal plans</h2><div className="divide-y divide-zinc-800 mt-3">{loading ? <p className="text-zinc-400 flex items-center gap-2"><LoadingDots/> Loading…</p> : saved.length===0 ? <p className="text-zinc-400 py-3">Your saved plans will appear here.</p> : saved.map(item=><div key={item.id} className="py-3 flex flex-wrap items-center justify-between gap-3"><div><p className="font-semibold">{item.label || "Meal plan"}</p><p className="text-xs text-zinc-400">{new Date(item.created_at).toLocaleDateString()} · {item.target_calories} kcal</p></div><div className="flex gap-2"><button className="gym-secondary" onClick={()=>restore(item)}>Load</button><button className="gym-secondary" onClick={()=>remove(item)}>Delete</button></div></div>)}</div></section>
  </div>;
}



