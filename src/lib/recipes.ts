import { FOODS, type FoodKey } from "./food-data";

export type Recipe = {
  name: string;
  kcal: number;
  protein: number;
  carbs: number;
  fats: number;
  fiber?: number;
  ingredients?: { food: FoodKey; grams: number }[];
  tags: ("veg"|"nonveg"|"breakfast"|"lunch"|"dinner"|"snack")[];
};

type Portions = Partial<Record<FoodKey, number>>;
const round = (value: number) => Math.round(value * 10) / 10;
function recipe(name: string, tags: Recipe["tags"], portions: Portions): Recipe {
  const ingredients = Object.entries(portions).map(([key, grams]) => ({ food: key as FoodKey, grams }));
  const totals = ingredients.reduce((sum, { food, grams }) => {
    const data = FOODS[food];
    return { kcal: sum.kcal + data.kcal * grams / 100, protein: sum.protein + data.protein * grams / 100,
      carbs: sum.carbs + data.carbs * grams / 100, fats: sum.fats + data.fats * grams / 100, fiber: sum.fiber + data.fiber * grams / 100 };
  }, { kcal: 0, protein: 0, carbs: 0, fats: 0, fiber: 0 });
  return { name, tags, ingredients, kcal: Math.round(totals.kcal), protein: round(totals.protein), carbs: round(totals.carbs), fats: round(totals.fats), fiber: round(totals.fiber) };
}

export const RECIPES: Recipe[] = [
  recipe("Banana peanut oats", ["veg","breakfast"], { oats:60,milk:200,banana:100,peanutButter:15,chia:8 }),
  recipe("Besan chilla with dahi", ["veg","breakfast"], { besan:80,onion:30,tomato:60,oil:6,greekYogurt:150 }),
  recipe("Greek yogurt fruit bowl", ["veg","breakfast","snack"], { greekYogurt:250,apple:100,almonds:20,oats:30 }),
  recipe("Paneer bhurji with roti", ["veg","breakfast","lunch","dinner"], { paneer:100,atta:65,onion:40,tomato:80,oil:5 }),
  recipe("Chole rice bowl", ["veg","lunch","dinner"], { chickpeas:180,rice:150,tomato:80,onion:50,oil:8 }),
  recipe("Dal rice with cucumber", ["veg","lunch","dinner"], { lentils:220,rice:150,cucumber:100,tomato:60,oil:6 }),
  recipe("Rajma brown rice", ["veg","lunch","dinner"], { beans:180,brownRice:180,onion:40,tomato:80,oil:8 }),
  recipe("Tofu vegetable rice", ["veg","lunch","dinner"], { tofu:200,rice:160,pepper:80,broccoli:80,oil:8 }),
  recipe("Palak paneer with roti", ["veg","lunch","dinner"], { paneer:100,spinach:150,atta:70,tomato:80,oil:5 }),
  recipe("Masoor dal and roti", ["veg","lunch","dinner"], { lentils:220,atta:75,tomato:80,onion:40,oil:7 }),
  recipe("Quinoa chickpea salad", ["veg","lunch","dinner"], { quinoa:180,chickpeas:150,cucumber:100,carrot:60,oil:7 }),
  recipe("Tofu quinoa bowl", ["veg","lunch","dinner"], { tofu:200,quinoa:180,peas:90,pepper:70,oil:6 }),
  recipe("Potato pea bowl with curd", ["veg","lunch","dinner"], { potato:200,peas:160,greekYogurt:200,oil:7 }),
  recipe("Banana peanut milk smoothie", ["veg","breakfast","snack"], { milk:250,banana:120,peanutButter:25 }),
  recipe("Dahi apple and peanuts", ["veg","snack"], { yogurt:200,apple:150,peanuts:25 }),
  recipe("Chickpea cucumber chaat", ["veg","snack"], { chickpeas:150,cucumber:80,tomato:80,oil:4 }),
  recipe("Egg and whole wheat toast", ["nonveg","breakfast"], { egg:150,bread:90,tomato:100,milk:150 }),
  recipe("Chicken rice bowl", ["nonveg","lunch","dinner"], { chicken:165,rice:180,broccoli:100,carrot:50,oil:7 }),
  recipe("Egg curry with rice", ["nonveg","lunch","dinner"], { egg:150,rice:180,tomato:100,onion:50,oil:8 }),
  recipe("Tuna yogurt sandwich", ["nonveg","lunch","snack"], { tuna:120,bread:100,greekYogurt:60,cucumber:60,tomato:50 }),
  recipe("Chicken sweet potato bowl", ["nonveg","lunch","dinner"], { chicken:150,sweetPotato:250,peas:100,oil:8 }),
];

type MealTotals = Pick<Recipe, "kcal" | "protein" | "carbs" | "fats"> & { fiber: number };
type MacroTargets = { proteinG: number; carbsG: number; fatsG: number; fiberG?: number };
type Candidate = { items: Recipe[]; names: string[]; totals: MealTotals; penalty: number; score: number };

const emptyTotals: MealTotals = { kcal: 0, protein: 0, carbs: 0, fats: 0, fiber: 0 };

function addMeal(totals: MealTotals, meal: Recipe): MealTotals {
  return { kcal: totals.kcal + meal.kcal, protein: round(totals.protein + meal.protein), carbs: round(totals.carbs + meal.carbs), fats: round(totals.fats + meal.fats), fiber: round(totals.fiber + (meal.fiber ?? 0)) };
}

function scoreTotals(totals: MealTotals, targetKcal: number, targets: MacroTargets | undefined, share: number) {
  const difference = (actual: number, target: number) => Math.abs(actual - target * share) / Math.max(1, target);
  let score = 3 * difference(totals.kcal, targetKcal);
  if (targets) {
    score += 2 * difference(totals.protein, targets.proteinG);
    score += difference(totals.carbs, targets.carbsG);
    score += difference(totals.fats, targets.fatsG);
    if (targets.fiberG) {
      score += 0.5 * Math.max(0, targets.fiberG * share - totals.fiber) / targets.fiberG;
      // Prefer practical portions without treating the fiber recommendation as an upper limit.
      score += 0.15 * Math.max(0, totals.fiber - targets.fiberG * share * 1.5) / targets.fiberG;
    }
  }
  return score;
}

export function planMeals(targetKcal: number, opts: {
  vegOnly?: boolean;
  maxMeals?: number;
  targets?: MacroTargets;
  alternative?: number;
} = {}) {
  if (!Number.isFinite(targetKcal) || targetKcal <= 0) throw new Error("Calculate a valid calorie target first.");
  const pool = RECIPES.filter(recipe => !opts.vegOnly || recipe.tags.includes("veg"));
  const count = Math.min(4, Math.max(2, Math.round(opts.maxMeals ?? 3)));
  const slots: Recipe["tags"][number][] = count === 2 ? ["lunch", "dinner"] : count === 3 ? ["breakfast", "lunch", "dinner"] : ["breakfast", "lunch", "dinner", "snack"];
  const shares = count === 2 ? [0.5, 0.5] : count === 3 ? [0.3, 0.35, 0.35] : [0.25, 0.3, 0.3, 0.15];

  // Keep the best partial plans at each meal slot. Use quarter-serving increments
  // to balance daily targets without forcing fractions that are difficult to measure.
  let candidates: Candidate[] = [{ items: [], names: [], totals: emptyTotals, score: 0, penalty: 0 }];
  let completedShare = 0;
  for (let index = 0; index < slots.length; index++) {
    const slot = slots[index];
    const share = shares[index];
    completedShare += share;
    const choices = pool.filter(recipe => recipe.tags.includes(slot));
    const available = choices.length ? choices : pool;
    const expanded: Candidate[] = [];

    const options = available.flatMap(base => Array.from({ length: 11 }, (_, index) => {
      const portions = (index + 2) / 4;
      const grams = Object.fromEntries(base.ingredients!.map(({ food, grams }) => [food, Math.max(1, Math.round(grams * portions))]));
      const meal = recipe(base.name + " · " + portions + " servings", [slot, ...base.tags.filter(tag => tag === "veg" || tag === "nonveg")], grams);
      return { base, meal };
    }));
    for (const candidate of candidates) {
      for (const { base, meal } of options) {
        if (candidate.names.includes(base.name) && available.some(item => !candidate.names.includes(item.name))) continue;
        const totals = addMeal(candidate.totals, meal);
        const penalty = candidate.penalty + 0.5 * Math.abs(meal.kcal - targetKcal * share) / targetKcal;
        expanded.push({ items: [...candidate.items, meal], names: [...candidate.names, base.name], totals, penalty, score: scoreTotals(totals, targetKcal, opts.targets, completedShare) + penalty });
      }
    }

    expanded.sort((a,b) => a.score-b.score);
    // Retain multiple portion choices per recipe combination so alternatives do not disappear.
    const retained = new Map<string, number>();
    candidates = expanded.filter(candidate => {
      const key = candidate.names.join("|");
      const seen = retained.get(key) || 0;
      if (seen >= 6) return false;
      retained.set(key,seen+1);
      return true;
    }).slice(0,160);
  }

  if (!candidates.length) throw new Error("No meals match the current preferences.");
  const best = candidates[0];
  const combinations = new Set<string>();
  const alternatives = candidates.filter(candidate => {
    const key = candidate.names.join("|");
    if (combinations.has(key) || candidate.score > best.score + 0.28) return false;
    combinations.add(key);
    return true;
  });
  const selected = alternatives[Math.max(0,Math.floor(opts.alternative || 0)) % alternatives.length] || best;
  return { items: selected.items, totals: selected.totals };
}
