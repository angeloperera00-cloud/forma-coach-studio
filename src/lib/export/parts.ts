/**
 * How a sheet is split into images for WhatsApp (shared by the browser and the image route).
 * Long days are cut into several images so text stays readable on a phone.
 */
import { sortDays } from "@/lib/domain/workout";
import { cellEntries, normalizeNutritionSettings } from "@/lib/domain/nutrition";

export const EXERCISES_PER_IMAGE = 7;
export const MEALS_PER_IMAGE = 4;

export interface ImagePart {
  /** query string for /api/image/... */
  query: string;
  /** label used in the file name and in the dialog */
  label: string;
}

type WorkoutLike = { days: { title: string | null; weekday: number; exercises: { id: string }[] }[] };

export function workoutDayLabel(day: { title: string | null }, position: number) {
  const name = day.title?.trim();
  return name ? `Giorno ${position + 1} – ${name}` : `Giorno ${position + 1}`;
}

export function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** One or more images per training day (days without exercises are skipped). */
export function workoutImageParts(plan: WorkoutLike): ImagePart[] {
  const parts: ImagePart[] = [];
  sortDays(plan.days).forEach((day, position) => {
    const chunks = chunk(day.exercises, EXERCISES_PER_IMAGE);
    chunks.forEach((_, k) => {
      const suffix = chunks.length > 1 ? ` (${k + 1} di ${chunks.length})` : "";
      parts.push({ query: `day=${position}&chunk=${k}`, label: `${workoutDayLabel(day, position)}${suffix}` });
    });
  });
  return parts;
}

type NutritionLike = Parameters<typeof normalizeNutritionSettings>[0] extends infer S
  ? { settings: S; meals: Parameters<typeof cellEntries>[0] }
  : never;

/** One or more images per day of the nutrition sheet (only days and meals with food). */
export function nutritionImageParts(plan: NutritionLike): ImagePart[] {
  const settings = normalizeNutritionSettings(plan.settings, plan.meals);
  const parts: ImagePart[] = [];
  for (const day of settings.days) {
    const meals = settings.meals.filter((m) => cellEntries(plan.meals, day.index, m.slot).length > 0);
    if (meals.length === 0) continue;
    const chunks = chunk(meals, MEALS_PER_IMAGE);
    chunks.forEach((_, k) => {
      const suffix = chunks.length > 1 ? ` (${k + 1} di ${chunks.length})` : "";
      parts.push({ query: `day=${day.index}&chunk=${k}`, label: `${day.name}${suffix}` });
    });
  }
  return parts;
}
