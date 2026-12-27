"use client";
import AnimatedSelect from "@/components/AnimatedSelect";
import { useEffect, useMemo, useState } from "react";
import RequireAuth from "@/components/RequireAuth";
import { mifflin, type MacroInput } from "@/lib/nutrition";
import { planMeals } from "@/lib/recipes";
import { supabase } from "@/lib/supabase";

type Units = { height: "cm" | "m" | "ft_in"; weight: "kg" | "lb" };

type MealPlan = ReturnType<typeof planMeals>;
type Nutrition = ReturnType<typeof mifflin>;

type SavedPlan = {
  id: string;
  created_at: string;
  target_calories: number;
  protein_g: number;
  carbs_g: number;
  fats_g: number;
  veg_only: boolean;
  meals_count: number;
  label: string | null;
  notes: string | null;
  plan: {
    inputs: { units?: Units } & Record<string, unknown>;
    nutrition: Nutrition;
    meals: MealPlan["items"];
    totals: MealPlan["totals"];
  };
};

export default function NutritionPage() {
  const [out, setOut] = useState<Nutrition | null>(null);
  const [units, setUnits] = useState<Units>({ height: "cm", weight: "kg" });
  const [form, setForm] = useState({
    target: "general_fitness",
    sex: "male",
    age: 22,
    heightCm: 175,
    heightM: 1.75,
    heightFt: 5,
    heightIn: 9,
    weightKg: 70,
    weightLb: 154,
    activity: "moderate",
  });

  // meal planner controls
  const [vegOnly, setVegOnly] = useState(false);
  const [meals, setMeals] = useState(3);
  const [mealPlan, setMealPlan] = useState<MealPlan | null>(null);

  // saved plans state
  const [saved, setSaved] = useState<SavedPlan[] | null>(null);
  const [loadingSaved, setLoadingSaved] = useState(false);

  // inline edit for a saved row
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState<string>("");
  const [editNotes, setEditNotes] = useState<string>("");

  const toCm = useMemo(() => {
    if (units.height === "cm") return Number(form.heightCm);
    if (units.height === "m") return Number(form.heightM) * 100;
    const ft = Number(form.heightFt) || 0;
    const inch = Number(form.heightIn) || 0;
    return ft * 30.48 + inch * 2.54;
  }, [units.height, form.heightCm, form.heightM, form.heightFt, form.heightIn]);

  const toKg = useMemo(() => {
    if (units.weight === "kg") return Number(form.weightKg);
    return (Number(form.weightLb) || 0) * 0.45359237;
  }, [units.weight, form.weightKg, form.weightLb]);

  async function fetchSaved() {
    setLoadingSaved(true);
    const { data: userRes } = await supabase.auth.getUser();
    const user = userRes.user;
    if (!user) {
      setSaved([]);
      setLoadingSaved(false);
      return;
    }
    const { data, error } = await supabase
      .from("meal_plans")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) console.error(error);
    setSaved((data as SavedPlan[] | null) ?? []);
    setLoadingSaved(false);
  }

  useEffect(() => {
    fetchSaved();
  }, []);

  async function savePlan() {
    if (!out || !mealPlan) return alert("Generate a meal plan first.");
    const { data: userRes } = await supabase.auth.getUser();
    const user = userRes.user;
    if (!user) return alert("Please sign in.");

    const defaultLabel = `${out.targetCal} kcal • ${meals} meals${vegOnly ? " • Veg" : ""}`;
    const payload = {
      user_id: user.id,
      target_calories: out.targetCal,
      protein_g: out.proteinG,
      carbs_g: out.carbsG,
      fats_g: out.fatsG,
      veg_only: vegOnly,
      meals_count: meals,
      label: defaultLabel,
      notes: null,
      plan: {
        inputs: { ...form, units },
        nutrition: out,
        meals: mealPlan.items,
        totals: mealPlan.totals,
      },
    };

    const { error } = await supabase.from("meal_plans").insert(payload);
    if (error) {
      console.error(error);
      alert("Failed to save plan.");
    } else {
      alert("Saved 👍");
      fetchSaved();
    }
  }

  function startEdit(p: SavedPlan) {
    setEditingId(p.id);
    setEditLabel(p.label ?? "");
    setEditNotes(p.notes ?? "");
  }
  function cancelEdit() {
    setEditingId(null);
    setEditLabel("");
    setEditNotes("");
  }
  async function applyEdit(id: string) {
    const { error } = await supabase
      .from("meal_plans")
      .update({ label: editLabel.trim() || null, notes: editNotes.trim() || null })
      .eq("id", id);
    if (error) {
      console.error(error);
      alert("Failed to update.");
    } else {
      setEditingId(null);
      fetchSaved();
    }
  }

  async function deletePlan(id: string) {
    if (!confirm("Delete this saved plan?")) return;
    const { error } = await supabase.from("meal_plans").delete().eq("id", id);
    if (error) {
      console.error(error);
      alert("Failed to delete.");
    } else {
      setSaved((prev) => (prev ? prev.filter((r) => r.id !== id) : prev));
    }
  }

  function loadPlan(p: SavedPlan) {
    // inputs
    if (p.plan?.inputs) {
      const i = p.plan.inputs;
      setUnits(i.units ?? { height: "cm", weight: "kg" });
      setForm((f) => ({ ...f, ...i }));
    }
    // nutrition + meals
    if (p.plan?.nutrition) setOut(p.plan.nutrition);
    if (p.plan?.meals && p.plan?.totals) setMealPlan({ items: p.plan.meals, totals: p.plan.totals });
    setVegOnly(p.veg_only);
    setMeals(p.meals_count);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Overwrite a saved plan with the CURRENT on-screen plan
  async function updateFromCurrent(id: string) {
    if (!out || !mealPlan) return alert("Generate a meal plan first.");
    const payload = {
      target_calories: out.targetCal,
      protein_g: out.proteinG,
      carbs_g: out.carbsG,
      fats_g: out.fatsG,
      veg_only: vegOnly,
      meals_count: meals,
      plan: {
        inputs: { ...form, units },
        nutrition: out,
        meals: mealPlan.items,
        totals: mealPlan.totals,
      },
    };
    const { error } = await supabase.from("meal_plans").update(payload).eq("id", id);
    if (error) {
      console.error(error);
      alert("Failed to update from current.");
    } else {
      alert("Updated ✅");
      fetchSaved();
    }
  }

  return (
    <RequireAuth>
      <div className="space-y-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold">Nutrition Planner</h1>
          <p className="text-white/70 text-sm">
            Choose your <span className="font-semibold">Target</span> and units. We’ll calculate calories & macros (Mifflin–St Jeor).
          </p>
        </div>

        {/* INPUT FORM */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const result = mifflin({
              goal: form.target as MacroInput["goal"],
              sex: form.sex as MacroInput["sex"],
              age: Number(form.age),
              heightCm: Math.round(toCm),
              weightKg: Math.round(toKg * 10) / 10,
              activity: form.activity as MacroInput["activity"],
            });
            setOut(result);
            setMealPlan(null); // reset previous plan
          }}
          className="grid grid-cols-2 gap-3"
        >
          {/* Target first */}
          <label className="flex flex-col gap-1 col-span-2">
            <span className="text-xs text-white/60">Target</span>
            <AnimatedSelect label="Target"
              className="bg-gray-900 p-2 rounded"
              value={form.target}
              onValueChange={selectedValue => setForm((f) => ({ ...f, target: selectedValue }))}
            >
              <option value="fat_loss">Lose Fat</option>
              <option value="muscle_gain">Build Muscle</option>
              <option value="strength">Get Stronger</option>
              <option value="general_fitness">General Fitness</option>
            </AnimatedSelect>
          </label>

          {/* Sex */}
          <label className="flex flex-col gap-1">
            <span className="text-xs text-white/60">Sex</span>
            <AnimatedSelect label="Sex"
              className="bg-gray-900 p-2 rounded"
              value={form.sex}
              onValueChange={selectedValue => setForm((f) => ({ ...f, sex: selectedValue }))}
            >
              <option>male</option>
              <option>female</option>
              <option>other</option>
            </AnimatedSelect>
          </label>

          {/* Age */}
          <label className="flex flex-col gap-1">
            <span className="text-xs text-white/60">Age</span>
            <input
              type="number"
              className="bg-gray-900 p-2 rounded"
              value={form.age}
              onChange={(e) => setForm((f) => ({ ...f, age: Number(e.target.value) }))}
            />
          </label>

          {/* Height unit */}
          <label className="flex flex-col gap-1">
            <span className="text-xs text-white/60">Height Unit</span>
            <AnimatedSelect label="Height Unit"
              className="bg-gray-900 p-2 rounded"
              value={units.height}
              onValueChange={selectedValue => setUnits((u) => ({ ...u, height: selectedValue as Units["height"] }))}
            >
              <option value="cm">cm</option>
              <option value="m">m</option>
              <option value="ft_in">ft + in</option>
            </AnimatedSelect>
          </label>

          {/* Height inputs */}
          {units.height === "cm" && (
            <label className="flex flex-col gap-1">
              <span className="text-xs text-white/60">Height (cm)</span>
              <input
                type="number"
                className="bg-gray-900 p-2 rounded"
                value={form.heightCm}
                onChange={(e) => setForm((f) => ({ ...f, heightCm: Number(e.target.value) }))}
              />
            </label>
          )}
          {units.height === "m" && (
            <label className="flex flex-col gap-1">
              <span className="text-xs text-white/60">Height (m)</span>
              <input
                type="number"
                step="0.01"
                className="bg-gray-900 p-2 rounded"
                value={form.heightM}
                onChange={(e) => setForm((f) => ({ ...f, heightM: Number(e.target.value) }))}
              />
            </label>
          )}
          {units.height === "ft_in" && (
            <div className="grid grid-cols-2 gap-3 col-span-1">
              <label className="flex flex-col gap-1">
                <span className="text-xs text-white/60">Feet (ft)</span>
                <input
                  type="number"
                  className="bg-gray-900 p-2 rounded"
                  value={form.heightFt}
                  onChange={(e) => setForm((f) => ({ ...f, heightFt: Number(e.target.value) }))}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-white/60">Inches (in)</span>
                <input
                  type="number"
                  className="bg-gray-900 p-2 rounded"
                  value={form.heightIn}
                  onChange={(e) => setForm((f) => ({ ...f, heightIn: Number(e.target.value) }))}
                />
              </label>
            </div>
          )}

          {/* Weight unit */}
          <label className="flex flex-col gap-1">
            <span className="text-xs text-white/60">Weight Unit</span>
            <AnimatedSelect label="Weight Unit"
              className="bg-gray-900 p-2 rounded"
              value={units.weight}
              onValueChange={selectedValue => setUnits((u) => ({ ...u, weight: selectedValue as Units["weight"] }))}
            >
              <option value="kg">kg</option>
              <option value="lb">lbs</option>
            </AnimatedSelect>
          </label>

          {/* Weight */}
          {units.weight === "kg" ? (
            <label className="flex flex-col gap-1">
              <span className="text-xs text-white/60">Weight (kg)</span>
              <input
                type="number"
                className="bg-gray-900 p-2 rounded"
                value={form.weightKg}
                onChange={(e) => setForm((f) => ({ ...f, weightKg: Number(e.target.value) }))}
              />
            </label>
          ) : (
            <label className="flex flex-col gap-1">
              <span className="text-xs text-white/60">Weight (lbs)</span>
              <input
                type="number"
                className="bg-gray-900 p-2 rounded"
                value={form.weightLb}
                onChange={(e) => setForm((f) => ({ ...f, weightLb: Number(e.target.value) }))}
              />
            </label>
          )}

          {/* Activity */}
          <label className="flex flex-col gap-1 col-span-2">
            <span className="text-xs text-white/60">Activity</span>
            <AnimatedSelect label="Activity"
              className="bg-gray-900 p-2 rounded"
              value={form.activity}
              onValueChange={selectedValue => setForm((f) => ({ ...f, activity: selectedValue }))}
            >
              <option>sedentary</option>
              <option>light</option>
              <option>moderate</option>
              <option>active</option>
              <option>athlete</option>
            </AnimatedSelect>
          </label>

          <button className="col-span-2 bg-white text-black py-2 rounded mt-2">Calculate</button>
        </form>

        {/* RESULTS + MEAL BUILDER */}
        {out && (
          <div className="grid gap-3 bg-gray-900 rounded-xl p-4">
            <div className="grid gap-1">
              <div className="text-sm">BMR: <span className="font-mono">{out.bmr}</span> kcal</div>
              <div className="text-sm">TDEE: <span className="font-mono">{out.tdee}</span> kcal</div>
              <div className="text-sm">Target Calories: <span className="font-mono">{out.targetCal}</span> kcal</div>
              <div className="text-sm">Protein: <span className="font-mono">{out.proteinG}</span> g</div>
              <div className="text-sm">Carbs: <span className="font-mono">{out.carbsG}</span> g</div>
              <div className="text-sm">Fats: <span className="font-mono">{out.fatsG}</span> g</div>
            </div>

            {/* planner controls */}
            <div className="flex items-center gap-3 pt-2">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={vegOnly} onChange={(e) => setVegOnly(e.target.checked)} />
                Veg only
              </label>
              <label className="flex items-center gap-2 text-sm">
                Meals:
                <AnimatedSelect label="Meals"
                  className="bg-black/40 p-1 rounded"
                  value={meals}
                  onValueChange={selectedValue => setMeals(Number(selectedValue))}
                >
                  <option>2</option>
                  <option>3</option>
                  <option>4</option>
                </AnimatedSelect>
              </label>
              <button
                onClick={() => setMealPlan(planMeals(out.targetCal, { vegOnly, maxMeals: meals, targets: out }))}
                className="bg-white text-black rounded px-3 py-1 text-sm"
              >
                Generate meal plan
              </button>

              {mealPlan && (
                <button
                  onClick={savePlan}
                  className="ml-auto bg-emerald-400 text-black rounded px-3 py-1 text-sm"
                >
                  Save to My Plans
                </button>
              )}
            </div>

            {/* plan display */}
            {mealPlan && (
              <div className="grid gap-2 border-t border-white/10 pt-3">
                <div className="font-semibold">Suggested Meals</div>
                <ul className="grid gap-2">
                  {mealPlan.items.map((r, i) => (
                    <li key={i} className="flex justify-between text-sm">
                      <span>{r.name}</span>
                      <span className="font-mono">{r.kcal} kcal • P{r.protein} C{r.carbs} F{r.fats}</span>
                    </li>
                  ))}
                </ul>
                <div className="text-sm text-white/80">
                  Total: <span className="font-mono">{mealPlan.totals.kcal}</span> kcal •
                  P<span className="font-mono">{mealPlan.totals.protein}</span> C
                  <span className="font-mono">{mealPlan.totals.carbs}</span> F
                  <span className="font-mono">{mealPlan.totals.fats}</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Saved plans list */}
        <div className="grid gap-2">
          <h2 className="font-semibold">My saved plans</h2>
          {loadingSaved ? (
            <div className="text-sm text-white/60">Loading…</div>
          ) : !saved || saved.length === 0 ? (
            <div className="text-sm text-white/60">No saved plans yet.</div>
          ) : (
            <ul className="grid gap-2">
              {saved.map((p) => (
                <li key={p.id} className="flex flex-col gap-2 bg-gray-900 rounded p-3 text-sm">
                  {editingId === p.id ? (
                    <>
                      <div className="grid sm:grid-cols-2 gap-2">
                        <label className="grid gap-1">
                          <span className="text-xs text-white/60">Label</span>
                          <input
                            className="bg-black/40 p-2 rounded"
                            value={editLabel}
                            onChange={(e) => setEditLabel(e.target.value)}
                            placeholder="e.g., Cutting Week 1"
                          />
                        </label>
                        <label className="grid gap-1">
                          <span className="text-xs text-white/60">Notes</span>
                          <input
                            className="bg-black/40 p-2 rounded"
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                            placeholder="Any notes..."
                          />
                        </label>
                      </div>
                      <div className="flex gap-2 justify-end">
                        <button onClick={() => applyEdit(p.id)} className="bg-emerald-400 text-black rounded px-3 py-1">Save</button>
                        <button onClick={cancelEdit} className="bg-black border border-white/20 rounded px-3 py-1">Cancel</button>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="font-medium">
                          {p.label ?? `${p.target_calories} kcal • ${p.meals_count} meals${p.veg_only ? " • Veg" : ""}`}
                        </div>
                        <div className="text-white/70">
                          {p.target_calories} kcal • P{p.protein_g} C{p.carbs_g} F{p.fats_g}
                          {p.notes ? ` — ${p.notes}` : ""}
                        </div>
                        <div className="text-white/50 text-xs">{new Date(p.created_at).toLocaleString()}</div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button className="bg-white text-black rounded px-3 py-1" onClick={() => loadPlan(p)}>Load</button>
                        <button className="bg-blue-400 text-black rounded px-3 py-1" onClick={() => updateFromCurrent(p.id)}>Update from current</button>
                        <button className="bg-black border border-white/20 rounded px-3 py-1" onClick={() => startEdit(p)}>Edit</button>
                        <button className="bg-red-500 text-white rounded px-3 py-1" onClick={() => deletePlan(p.id)}>Delete</button>
                        <button className="bg-black border border-white/20 rounded px-3 py-1" onClick={() => alert(JSON.stringify(p.plan, null, 2))}>View JSON</button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </RequireAuth>
  );
}

