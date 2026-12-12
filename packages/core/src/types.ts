/** Shared domain types. These mirror the database tables in supabase/migrations. */

export type Sex = 'male' | 'female';

export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'very_active';

export type Goal =
  | 'strength'
  | 'fat_loss'
  | 'muscle_gain'
  | 'pain_free'
  | 'habit'
  | 'performance';

export type DayType = 'training' | 'rest';

/** "varies" means the athlete has no fixed training time (the default for this deployment). */
export type TrainingTimePreference = 'morning' | 'midday' | 'evening' | 'varies';

export type Effort = 'easy' | 'good' | 'hard';

export interface BodyStats {
  sex: Sex;
  ageYears: number;
  heightCm: number;
  weightKg: number;
}

export interface MacroTargets {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface MealTarget extends MacroTargets {
  /** 0-based meal slot, e.g. 0 = breakfast when mealsPerDay = 3. */
  slot: number;
  label: string;
  /** Present when the slot sits right before or after a planned session. */
  role?: 'pre_workout' | 'post_workout';
}

/** A result that either passes or lists every rule it broke. */
export interface CheckResult {
  ok: boolean;
  violations: Violation[];
  warnings: Violation[];
}

export interface Violation {
  code: string;
  message: string;
  detail?: Record<string, unknown>;
}
