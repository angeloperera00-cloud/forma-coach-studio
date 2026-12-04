import type { FoodSource } from "./constants";
import type { Food, MealDef, MealEntry, Nutrients, NullableNutrients, NutritionDay, NutritionSettings, NutritionTargets, RecipeIngredient } from "./types";
import { DEFAULT_MEAL_SLOTS, MEAL_SLOT_LABELS, WEEKDAY_LABELS, isBuiltinSlot, type MealSlot } from "./constants";
import { round } from "@/lib/utils";

export const ZERO: Nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

const scale = (v: number | null, f: number, digits: number) => (v === null ? null : round(v * f, digits));

/** Scales per-100 values to a portion. Unknown values stay unknown (null). */
export function scaleNutrients(per100: NullableNutrients, amount: number): NullableNutrients {
  const f = amount / 100;
  return { kcal: scale(per100.kcal, f, 0), protein: scale(per100.protein, f, 1), carbs: scale(per100.carbs, f, 1), fat: scale(per100.fat, f, 1) };
}

/** True when all four values are known. */
export function isComplete(n: NullableNutrients): n is Nutrients {
  return n.kcal !== null && n.protein !== null && n.carbs !== null && n.fat !== null;
}

export function hasAnyNutrient(n: NullableNutrients): boolean {
  return n.kcal !== null || n.protein !== null || n.carbs !== null || n.fat !== null;
}

export function addNutrients(a: Nutrients, b: Nutrients): Nutrients {
  return { kcal: a.kcal + b.kcal, protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat };
}

/** Energy from macros (Atwater 4/4/9) — used for consistency hints, never to invent values. */
export function kcalFromMacros(n: Pick<Nutrients, "protein" | "carbs" | "fat">): number {
  return n.protein * 4 + n.carbs * 4 + n.fat * 9;
}

/**
 * Recipe nutrition is derived strictly from ingredient data in the library.
 * Missing ingredients are reported; a value unknown for any ingredient makes that total unknown.
 */
export function computeRecipe(ingredients: RecipeIngredient[], foodsById: Map<string, Food>, servings: number) {
  const totals: NullableNutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  let totalWeight = 0;
  const missing: string[] = [];
  for (const ing of ingredients) {
    const food = foodsById.get(ing.foodId);
    if (!food) {
      missing.push(ing.foodId);
      continue;
    }
    const part = scaleNutrients(food.per100, ing.amount);
    for (const k of ["kcal", "protein", "carbs", "fat"] as const) {
      const cur = totals[k];
      const add = part[k];
      totals[k] = cur === null || add === null ? null : cur + add;
    }
    totalWeight += ing.amount;
  }
  const per = (v: number | null, digits: number) => (v === null || totalWeight <= 0 ? (totalWeight <= 0 ? 0 : null) : round((v / totalWeight) * 100, digits));
  const per100: NullableNutrients = { kcal: per(totals.kcal, 1), protein: per(totals.protein, 2), carbs: per(totals.carbs, 2), fat: per(totals.fat, 2) };
  const safeServings = Math.max(1, servings);
  return {
    totals: { kcal: scale(totals.kcal, 1, 0), protein: scale(totals.protein, 1, 1), carbs: scale(totals.carbs, 1, 1), fat: scale(totals.fat, 1, 1) } as NullableNutrients,
    totalWeight: round(totalWeight, 1),
    servingSize: round(totalWeight / safeServings, 1),
    perServing: scaleNutrients(per100, totalWeight / safeServings),
    per100,
    missing,
  };
}

/** Fields of a meal entry derived from a library food at a given amount. */
export function mealFieldsFromFood(food: Food, amount = food.servingSize) {
  const n = scaleNutrients(food.per100, amount);
  return {
    foodId: food.id,
    name: food.name,
    imageUrl: food.imageUrl,
    amount: round(amount, 1),
    unit: food.unit,
    kcal: n.kcal,
    protein: n.protein,
    carbs: n.carbs,
    fat: n.fat,
    nutritionSource: hasAnyNutrient(n) ? ("food" as const) : null,
  };
}

export interface NutritionSummary extends Nutrients {
  /** main items counted (alternatives excluded) */
  entries: number;
  /** items without calorie data (excluded from totals) */
  unknown: number;
  /** items with calories but at least one macro missing (macro totals are a lower bound) */
  partial: number;
  /** items whose values were typed by the coach (not from the library) */
  manual: number;
}

/** Totals of the main items. Alternatives ("oppure") are never added. Unknown values are never counted as 0 silently: they are reported. */
export function summarize(entries: MealEntry[]): NutritionSummary {
  const out: NutritionSummary = { ...ZERO, entries: 0, unknown: 0, partial: 0, manual: 0 };
  for (const e of entries) {
    if (e.alternative) continue;
    out.entries++;
    if (e.kcal === null) {
      out.unknown++;
      continue;
    }
    if (e.nutritionSource === "manual") out.manual++;
    if (e.protein === null || e.carbs === null || e.fat === null) out.partial++;
    out.kcal += e.kcal;
    out.protein += e.protein ?? 0;
    out.carbs += e.carbs ?? 0;
    out.fat += e.fat ?? 0;
  }
  out.kcal = round(out.kcal, 0);
  out.protein = round(out.protein, 1);
  out.carbs = round(out.carbs, 1);
  out.fat = round(out.fat, 1);
  return out;
}

export function daySummary(meals: MealEntry[], day: number): NutritionSummary {
  return summarize(meals.filter((m) => m.day === day));
}

/** Average over the days of the sheet that contain at least one item with known calories. */
export function weeklyAverage(meals: MealEntry[], dayIndexes: number[] = [0, 1, 2, 3, 4, 5, 6]): (Nutrients & { days: number }) | null {
  const days = dayIndexes.map((d) => daySummary(meals, d)).filter((s) => s.entries > 0 && s.entries > s.unknown);
  if (days.length === 0) return null;
  const sum = days.reduce<Nutrients>((acc, s) => addNutrients(acc, s), { ...ZERO });
  return {
    kcal: round(sum.kcal / days.length, 0),
    protein: round(sum.protein / days.length, 1),
    carbs: round(sum.carbs / days.length, 1),
    fat: round(sum.fat / days.length, 1),
    days: days.length,
  };
}

export function cellEntries(meals: MealEntry[], day: number, slot: MealSlot): MealEntry[] {
  return meals.filter((m) => m.day === day && m.slot === slot).sort((a, b) => a.position - b.position);
}

export function macroSplit(n: Pick<Nutrients, "protein" | "carbs" | "fat">) {
  const p = n.protein * 4;
  const c = n.carbs * 4;
  const f = n.fat * 9;
  const total = p + c + f;
  if (total <= 0) return { protein: 0, carbs: 0, fat: 0 };
  return { protein: Math.round((p / total) * 100), carbs: Math.round((c / total) * 100), fat: Math.round((f / total) * 100) };
}

export function hasTargets(t: NutritionTargets): boolean {
  return t.kcal !== null || t.protein !== null || t.carbs !== null || t.fat !== null;
}

/* ------------------------------ days and meals ------------------------------ */

/** Name shown for a meal (custom name, else the standard Italian label). */
export function mealLabel(def: Pick<MealDef, "slot" | "name">): string {
  if (def.name?.trim()) return def.name.trim();
  return isBuiltinSlot(def.slot) ? MEAL_SLOT_LABELS[def.slot] : "Pasto";
}

export function defaultMeals(): MealDef[] {
  return DEFAULT_MEAL_SLOTS.map((slot) => ({ slot, name: null, time: null, notes: null }));
}

/** New sheet: one "typical day" with the five standard meals. */
export function defaultNutritionSettings(): NutritionSettings {
  return { days: [{ index: 0, name: "Giornata tipo" }], meals: defaultMeals() };
}

/**
 * Makes settings consistent with the stored items: every day and meal that contains food is listed
 * (sheets created before days/meals could be named get Monday…Sunday and the standard meals).
 */
export function normalizeNutritionSettings(settings: Partial<NutritionSettings> | null | undefined, meals: Pick<MealEntry, "day" | "slot">[]): NutritionSettings {
  const legacy = !settings || !Array.isArray(settings.days) || settings.days.length === 0;
  let days: NutritionDay[] = legacy
    ? meals.length
      ? [0, 1, 2, 3, 4, 5, 6].filter((d) => meals.some((m) => m.day === d)).map((index) => ({ index, name: WEEKDAY_LABELS[index] }))
      : [{ index: 0, name: "Giornata tipo" }]
    : settings!.days!.filter((d) => Number.isInteger(d.index) && d.index >= 0 && d.index <= 6).map((d) => ({ index: d.index, name: String(d.name ?? "").trim() || `Giorno ${d.index + 1}` }));
  for (const m of meals) if (!days.some((d) => d.index === m.day)) days.push({ index: m.day, name: legacy ? WEEKDAY_LABELS[m.day] : `Giorno ${m.day + 1}` });
  const seen = new Set<number>();
  days = days.filter((d) => (seen.has(d.index) ? false : (seen.add(d.index), true)));

  let defs: MealDef[] = Array.isArray(settings?.meals) && settings.meals.length ? settings.meals.map((m) => ({ slot: m.slot, name: m.name ?? null, time: m.time ?? null, notes: m.notes ?? null, preparation: m.preparation ?? null, imageUrl: m.imageUrl ?? null })) : legacy ? [] : defaultMeals();
  if (legacy) {
    const used = new Set(meals.map((m) => m.slot));
    defs = [...DEFAULT_MEAL_SLOTS, "pre_bed" as const].filter((s) => DEFAULT_MEAL_SLOTS.includes(s as (typeof DEFAULT_MEAL_SLOTS)[number]) || used.has(s)).map((slot) => ({ slot, name: null, time: null, notes: null }));
  }
  for (const m of meals) if (!defs.some((d) => d.slot === m.slot)) defs.push({ slot: m.slot, name: null, time: null, notes: null });
  const seenSlots = new Set<string>();
  defs = defs.filter((d) => (seenSlots.has(d.slot) ? false : (seenSlots.add(d.slot), true)));
  return { days, meals: defs };
}

/* ------------------------------ value quality ------------------------------ */

/**
 * Where the values of an item come from:
 * - verified: library food with a declared source (label, food tables…)
 * - estimated: indicative library values, values typed by the coach, or a food no longer in the library
 * - unavailable: calories unknown (excluded from totals)
 */
export type ValueQuality = "verified" | "estimated" | "unavailable";

export function entryQuality(e: Pick<MealEntry, "kcal" | "foodId" | "nutritionSource">, sourceOf: (foodId: string) => FoodSource | undefined): ValueQuality {
  if (e.kcal === null) return "unavailable";
  if (e.nutritionSource === "food" && e.foodId && sourceOf(e.foodId) === "external") return "verified";
  return "estimated";
}

export interface QualitySummary extends NutritionSummary {
  verified: number;
  estimated: number;
}

export function summarizeQuality(entries: MealEntry[], sourceOf: (foodId: string) => FoodSource | undefined): QualitySummary {
  const base = summarize(entries);
  let verified = 0;
  let estimated = 0;
  for (const e of entries) {
    if (e.alternative) continue;
    const q = entryQuality(e, sourceOf);
    if (q === "verified") verified++;
    else if (q === "estimated") estimated++;
  }
  return { ...base, verified, estimated };
}

/** "Totale verificato" only when every counted item is verified and nothing is missing. */
export function totalLabel(s: Pick<QualitySummary, "entries" | "verified" | "estimated" | "unknown" | "partial">): string {
  if (s.entries === 0) return "Totale";
  if (s.unknown > 0 || s.partial > 0) return "Totale parziale";
  return s.estimated > 0 ? "Totale stimato" : "Totale verificato";
}

/* --------------------------------- display --------------------------------- */

/** "80 g", "1,5 pz", "250 ml"; "" when no quantity. */
export function formatAmount(amount: number | null, unit: string | null): string {
  if (amount === null) return "";
  return `${amount.toLocaleString("it-IT", { maximumFractionDigits: 1 })}${unit ? ` ${unit}` : ""}`;
}

/** Items of one meal grouped as main food + its alternatives ("oppure"). */
export function groupAlternatives<T extends Pick<MealEntry, "alternative" | "position">>(entries: T[]): { main: T; alternatives: T[] }[] {
  const groups: { main: T; alternatives: T[] }[] = [];
  for (const e of [...entries].sort((a, b) => a.position - b.position)) {
    const last = groups[groups.length - 1];
    if (e.alternative && last) last.alternatives.push(e);
    else groups.push({ main: e, alternatives: [] });
  }
  return groups;
}

/** "1.850 kcal · P 120 g · C 200 g · G 60 g" (unknown parts omitted). */
export function totalsText(s: Pick<NutritionSummary, "kcal" | "protein" | "carbs" | "fat" | "entries" | "unknown">): string {
  const n = (v: number, d = 0) => v.toLocaleString("it-IT", { maximumFractionDigits: d });
  if (s.entries === s.unknown) return "valori non disponibili";
  return `${n(s.kcal)} kcal · P ${n(s.protein, 1)} g · C ${n(s.carbs, 1)} g · G ${n(s.fat, 1)} g`;
}
