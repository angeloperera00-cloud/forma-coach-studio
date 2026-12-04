"use client";

import type { MealDef, MealEntry, NutritionDay, NutritionPlan } from "@/lib/domain/types";
import { MAX_DAYS, WEEKDAY_LABELS, type MealSlot } from "@/lib/domain/constants";
import { defaultMeals, normalizeNutritionSettings } from "@/lib/domain/nutrition";
import type { NutritionPlanInput } from "@/lib/domain/schemas";
import { uuid } from "@/lib/id";
import { moveItem } from "@/lib/utils";
import { useHistoryReducer } from "@/components/editor/use-history";

export interface NState {
  plan: NutritionPlan;
  /** selected day (index stored in meal entries) */
  day: number | null;
}

export type DaysPreset = "single" | "training" | "week";
export type MealPatch = Partial<Omit<MealDef, "slot">>;
export type ItemPatch = Partial<Omit<MealEntry, "id" | "day" | "slot" | "position">>;

export type NAction =
  | { type: "meta"; patch: Partial<Pick<NutritionPlan, "name" | "clientId" | "notes">> }
  | { type: "status"; status: NutritionPlan["status"] }
  | { type: "select-day"; index: number }
  | { type: "add-day"; name?: string }
  | { type: "rename-day"; index: number; name: string }
  | { type: "duplicate-day"; index: number }
  | { type: "remove-day"; index: number }
  | { type: "move-day"; index: number; dir: -1 | 1 }
  | { type: "preset"; preset: DaysPreset }
  | { type: "add-meal"; def: MealDef }
  | { type: "update-meal"; slot: MealSlot; patch: MealPatch }
  | { type: "remove-meal"; slot: MealSlot }
  | { type: "move-meal"; slot: MealSlot; dir: -1 | 1 }
  | { type: "add-items"; day: number; slot: MealSlot; entries: MealEntry[]; afterId?: string }
  | { type: "update-item"; id: string; patch: ItemPatch }
  | { type: "remove-item"; id: string }
  | { type: "move-item"; id: string; dir: -1 | 1 }
  | { type: "duplicate-item"; id: string }
  | { type: "copy-meal"; slot: MealSlot; from: number; to: number[] }
  | { type: "clear-cell"; day: number; slot: MealSlot }
  | { type: "targets"; targets: NutritionPlan["targets"] }
  | { type: "replace-plan"; plan: NutritionPlan }
  | { type: "server-saved"; plan: NutritionPlan };

export function contentSnapshot(plan: NutritionPlan) {
  const meals = [...plan.meals].sort((a, b) => a.id.localeCompare(b.id));
  return JSON.stringify({ c: plan.clientId, n: plan.name, o: plan.notes, s: plan.status, t: plan.targets, g: plan.settings, m: meals });
}

const cellKey = (m: Pick<MealEntry, "day" | "slot">) => `${m.day}:${m.slot}`;

/** Keeps positions 0..n inside every day/meal; the first item of a meal is never an alternative. */
function reindex(meals: MealEntry[]): MealEntry[] {
  const counters = new Map<string, number>();
  return [...meals]
    .sort((a, b) => a.day - b.day || a.slot.localeCompare(b.slot) || a.position - b.position)
    .map((m) => {
      const k = cellKey(m);
      const p = counters.get(k) ?? 0;
      counters.set(k, p + 1);
      const alternative = p === 0 ? false : m.alternative;
      return m.position === p && m.alternative === alternative ? m : { ...m, position: p, alternative };
    });
}

function cell(meals: MealEntry[], day: number, slot: MealSlot) {
  return meals.filter((m) => m.day === day && m.slot === slot).sort((a, b) => a.position - b.position);
}

/** Replaces one day/meal cell with the given ordered items. */
function setCell(meals: MealEntry[], day: number, slot: MealSlot, items: MealEntry[]) {
  return reindex([...meals.filter((m) => !(m.day === day && m.slot === slot)), ...items.map((m, position) => ({ ...m, day, slot, position }))]);
}

const freeIndex = (days: NutritionDay[]) => [0, 1, 2, 3, 4, 5, 6].find((i) => !days.some((d) => d.index === i));

export const newMealSlot = (): MealSlot => `custom_${uuid().replace(/-/g, "").slice(0, 10)}` as MealSlot;

function withSettings(state: NState, fn: (s: NutritionPlan["settings"]) => NutritionPlan["settings"]): NState {
  return { ...state, plan: { ...state.plan, settings: fn(state.plan.settings) } };
}

export function reducer(state: NState, action: NAction): NState {
  const { plan } = state;
  const { days, meals: defs } = plan.settings;
  const setMeals = (meals: MealEntry[]) => ({ ...state, plan: { ...state.plan, meals: reindex(meals) } });
  switch (action.type) {
    case "meta":
      return { ...state, plan: { ...plan, ...action.patch } };
    case "status":
      return { ...state, plan: { ...plan, status: action.status } };
    case "select-day":
      return { ...state, day: action.index };
    case "add-day": {
      const index = freeIndex(days);
      if (index === undefined || days.length >= MAX_DAYS) return state;
      const name = action.name?.trim() || `Giorno ${days.length + 1}`;
      return { ...withSettings(state, (s) => ({ ...s, days: [...s.days, { index, name }] })), day: index };
    }
    case "rename-day":
      return withSettings(state, (s) => ({ ...s, days: s.days.map((d) => (d.index === action.index ? { ...d, name: action.name } : d)) }));
    case "duplicate-day": {
      const index = freeIndex(days);
      const src = days.find((d) => d.index === action.index);
      if (index === undefined || !src || days.length >= MAX_DAYS) return state;
      const at = days.findIndex((d) => d.index === action.index);
      const copyDay = { index, name: `${src.name} (copia)`.slice(0, 40) };
      const nextDays = [...days.slice(0, at + 1), copyDay, ...days.slice(at + 1)];
      const copies = plan.meals.filter((m) => m.day === action.index).map((m) => ({ ...m, id: uuid(), day: index }));
      return { plan: { ...plan, settings: { ...plan.settings, days: nextDays }, meals: reindex([...plan.meals, ...copies]) }, day: index };
    }
    case "remove-day": {
      if (days.length <= 1) return state;
      const at = days.findIndex((d) => d.index === action.index);
      const nextDays = days.filter((d) => d.index !== action.index);
      const day = state.day === action.index ? (nextDays[Math.min(at, nextDays.length - 1)]?.index ?? null) : state.day;
      return { plan: { ...plan, settings: { ...plan.settings, days: nextDays }, meals: plan.meals.filter((m) => m.day !== action.index) }, day };
    }
    case "move-day": {
      const i = days.findIndex((d) => d.index === action.index);
      const j = i + action.dir;
      if (i < 0 || j < 0 || j >= days.length) return state;
      return withSettings(state, (s) => ({ ...s, days: moveItem(s.days, i, j) }));
    }
    case "preset": {
      if (plan.meals.length > 0) return state;
      const presets: Record<DaysPreset, NutritionDay[]> = {
        single: [{ index: 0, name: "Giornata tipo" }],
        training: [
          { index: 0, name: "Giorno di allenamento" },
          { index: 1, name: "Giorno di riposo" },
        ],
        week: WEEKDAY_LABELS.map((name, index) => ({ index, name })),
      };
      return { ...withSettings(state, (s) => ({ ...s, days: presets[action.preset] })), day: 0 };
    }
    case "add-meal":
      if (defs.length >= 12) return state;
      if (defs.some((m) => m.slot === action.def.slot)) return state;
      return withSettings(state, (s) => ({ ...s, meals: [...s.meals, action.def] }));
    case "update-meal":
      return withSettings(state, (s) => ({ ...s, meals: s.meals.map((m) => (m.slot === action.slot ? { ...m, ...action.patch } : m)) }));
    case "remove-meal":
      return { ...state, plan: { ...plan, settings: { ...plan.settings, meals: defs.filter((m) => m.slot !== action.slot) }, meals: plan.meals.filter((m) => m.slot !== action.slot) } };
    case "move-meal": {
      const i = defs.findIndex((m) => m.slot === action.slot);
      const j = i + action.dir;
      if (i < 0 || j < 0 || j >= defs.length) return state;
      return withSettings(state, (s) => ({ ...s, meals: moveItem(s.meals, i, j) }));
    }
    case "add-items": {
      const current = cell(plan.meals, action.day, action.slot);
      let at = current.length;
      if (action.afterId) {
        const i = current.findIndex((m) => m.id === action.afterId);
        if (i >= 0) {
          at = i + 1;
          while (at < current.length && current[at].alternative) at++;
        }
      }
      const next = [...current.slice(0, at), ...action.entries, ...current.slice(at)];
      return setMeals(setCell(plan.meals, action.day, action.slot, next));
    }
    case "update-item":
      return setMeals(plan.meals.map((m) => (m.id === action.id ? { ...m, ...action.patch } : m)));
    case "remove-item":
      return setMeals(plan.meals.filter((m) => m.id !== action.id));
    case "move-item": {
      const item = plan.meals.find((m) => m.id === action.id);
      if (!item) return state;
      const list = cell(plan.meals, item.day, item.slot);
      const i = list.findIndex((m) => m.id === action.id);
      const j = i + action.dir;
      if (j < 0 || j >= list.length) return state;
      return setMeals(setCell(plan.meals, item.day, item.slot, moveItem(list, i, j)));
    }
    case "duplicate-item": {
      const item = plan.meals.find((m) => m.id === action.id);
      if (!item) return state;
      const list = cell(plan.meals, item.day, item.slot);
      const i = list.findIndex((m) => m.id === action.id);
      const next = [...list.slice(0, i + 1), { ...item, id: uuid() }, ...list.slice(i + 1)];
      return setMeals(setCell(plan.meals, item.day, item.slot, next));
    }
    case "copy-meal": {
      const source = cell(plan.meals, action.from, action.slot);
      let meals = plan.meals;
      for (const day of action.to) {
        if (day === action.from) continue;
        meals = setCell(meals, day, action.slot, source.map((m) => ({ ...m, id: uuid() })));
      }
      return setMeals(meals);
    }
    case "clear-cell":
      return setMeals(plan.meals.filter((m) => !(m.day === action.day && m.slot === action.slot)));
    case "targets":
      return { ...state, plan: { ...plan, targets: action.targets } };
    case "replace-plan": {
      const settings = normalizeNutritionSettings(action.plan.settings, action.plan.meals);
      return { plan: { ...action.plan, settings, meals: reindex(action.plan.meals) }, day: settings.days[0]?.index ?? 0 };
    }
    case "server-saved":
      return { ...state, plan: { ...plan, updatedAt: action.plan.updatedAt, publishedAt: action.plan.publishedAt, createdAt: action.plan.createdAt } };
  }
}

function undoKey(a: NAction): string | null {
  switch (a.type) {
    case "meta":
      return `meta:${Object.keys(a.patch).join(",")}`;
    case "rename-day":
      return `day:${a.index}`;
    case "update-meal":
      return `meal:${a.slot}:${Object.keys(a.patch).join(",")}`;
    case "update-item":
      return `item:${a.id}:${Object.keys(a.patch).join(",")}`;
    case "select-day":
    case "server-saved":
    case "status":
      return null;
    default:
      return `!${a.type}`;
  }
}

function carry(from: NState, to: NState): NState {
  const day = to.plan.settings.days.some((d) => d.index === from.day) ? from.day : (to.plan.settings.days[0]?.index ?? null);
  return { plan: { ...to.plan, status: from.plan.status, updatedAt: from.plan.updatedAt, publishedAt: from.plan.publishedAt }, day };
}

export function useNutritionEditor(initial: NutritionPlan) {
  const h = useHistoryReducer<NState, NAction>(
    reducer,
    () => {
      const settings = normalizeNutritionSettings(initial.settings, initial.meals);
      return { plan: { ...initial, settings, meals: reindex(initial.meals) }, day: settings.days[0]?.index ?? 0 };
    },
    undoKey,
    carry,
  );
  return h;
}

export function emptySettings(): NutritionPlan["settings"] {
  return { days: [{ index: 0, name: "Giornata tipo" }], meals: defaultMeals() };
}

export function toNutritionInput(plan: NutritionPlan): NutritionPlanInput {
  const settings = normalizeNutritionSettings(plan.settings, plan.meals);
  return {
    id: plan.id,
    clientId: plan.clientId,
    name: plan.name.trim() || "Scheda alimentare",
    notes: plan.notes?.trim() || null,
    status: plan.status === "published" ? "published" : "draft",
    weekStart: plan.weekStart,
    targets: plan.targets,
    settings: {
      days: settings.days.map((d) => ({ index: d.index, name: d.name.trim().slice(0, 40) || `Giorno ${d.index + 1}` })),
      meals: settings.meals.map((m) => ({
        slot: m.slot,
        name: m.name?.trim() || null,
        time: m.time || null,
        notes: m.notes?.trim() || null,
        preparation: m.preparation?.trim() || null,
        imageUrl: m.imageUrl ?? null,
      })),
    },
    meals: reindex(plan.meals).map((m) => ({
      id: m.id,
      day: m.day,
      slot: m.slot,
      position: m.position,
      foodId: m.foodId,
      name: m.name.trim() || "Alimento",
      imageUrl: m.imageUrl,
      amount: m.amount,
      unit: m.unit,
      kcal: m.kcal,
      protein: m.protein,
      carbs: m.carbs,
      fat: m.fat,
      nutritionSource: m.nutritionSource,
      notes: m.notes?.trim() || null,
      alternative: m.alternative,
    })),
  };
}
