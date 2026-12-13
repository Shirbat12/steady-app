import type { DayType, MacroTargets, MealTarget } from './types.js';

/**
 * Per-meal targets. The athlete sets meals per day (default 3) in Settings.
 * Training time "varies", so the post-workout meal is derived per day from the
 * planned or logged session time. With no known time, the day is split evenly.
 */

export const DEFAULT_MEAL_LABELS: Record<number, string[]> = {
  3: ['Breakfast', 'Lunch', 'Dinner'],
  4: ['Breakfast', 'Lunch', 'Snack', 'Dinner'],
  5: ['Breakfast', 'Snack', 'Lunch', 'Snack', 'Dinner'],
};

/** Typical eating hours used only to locate the meal after a session. Editable in Settings. */
export const DEFAULT_MEAL_HOURS: Record<number, number[]> = {
  3: [8, 13, 19],
  4: [8, 13, 16, 19.5],
  5: [8, 10.5, 13, 16, 19.5],
};

const CARB_WEIGHTS = { pre: 1.4, post: 1.6, other: 1 } as const;
const FAT_WEIGHTS = { pre: 0.4, post: 0.8, other: 1 } as const;

export interface MealSplitOptions {
  mealsPerDay: number;
  dayType: DayType;
  /** Slot that follows the session (0-based). null/undefined = unknown, so split evenly. */
  postWorkoutSlot?: number | null;
  labels?: string[];
}

/** First meal slot whose usual hour is at least 30 minutes after the session ends. */
export function postWorkoutSlotForTime(sessionEndHour: number, mealHours: number[]): number | null {
  const idx = mealHours.findIndex((h) => h >= sessionEndHour + 0.5);
  return idx === -1 ? null : idx;
}

/** Split `total` into integers proportional to `weights`, preserving the exact sum. */
export function apportion(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const floors = raw.map(Math.floor);
  let remainder = total - floors.reduce((a, b) => a + b, 0);
  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac);
  for (const { i } of order) {
    if (remainder <= 0) break;
    floors[i] = (floors[i] ?? 0) + 1;
    remainder -= 1;
  }
  return floors;
}

export function splitIntoMeals(day: MacroTargets, opts: MealSplitOptions): MealTarget[] {
  const n = opts.mealsPerDay;
  if (!Number.isInteger(n) || n < 2 || n > 6) {
    throw new Error(`mealsPerDay must be an integer between 2 and 6, got ${n}`);
  }
  const labels = opts.labels ?? DEFAULT_MEAL_LABELS[n] ?? Array.from({ length: n }, (_, i) => `Meal ${i + 1}`);

  const post =
    opts.dayType === 'training' && opts.postWorkoutSlot != null && opts.postWorkoutSlot >= 0 && opts.postWorkoutSlot < n
      ? opts.postWorkoutSlot
      : null;
  const pre = post != null && post - 1 >= 0 ? post - 1 : null;

  const role = (i: number): 'pre' | 'post' | 'other' => (i === post ? 'post' : i === pre ? 'pre' : 'other');

  const protein = apportion(day.proteinG, Array(n).fill(1));
  const carbs = apportion(day.carbsG, labels.map((_, i) => CARB_WEIGHTS[role(i)]));
  const fat = apportion(day.fatG, labels.map((_, i) => FAT_WEIGHTS[role(i)]));
  // Daily macros are rounded, so their 4/4/9 kcal rarely equals day.kcal exactly. Split the
  // daily kcal in proportion to each meal's macro kcal so meal totals equal the target.
  const kcal = apportion(
    day.kcal,
    labels.map((_, i) => (protein[i] ?? 0) * 4 + (carbs[i] ?? 0) * 4 + (fat[i] ?? 0) * 9),
  );

  return labels.map((label, i) => {
    const p = protein[i] ?? 0;
    const c = carbs[i] ?? 0;
    const f = fat[i] ?? 0;
    const r = role(i);
    return {
      slot: i,
      label,
      proteinG: p,
      carbsG: c,
      fatG: f,
      kcal: kcal[i] ?? 0,
      ...(r === 'pre' ? { role: 'pre_workout' as const } : r === 'post' ? { role: 'post_workout' as const } : {}),
    };
  });
}
