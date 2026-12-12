import type { ActivityLevel, BodyStats, Goal, MacroTargets, Sex } from './types.js';

/**
 * Nutrition engine. Pure functions only: the AI coach must call these
 * (through the `calculate_nutrition_targets` tool) instead of estimating numbers.
 *
 * References (see docs/architecture.md):
 * - Mifflin-St Jeor resting energy equation.
 * - ISSN position stand on protein (2017): 1.4-2.0 g/kg/day sufficient for most exercising people.
 */

export const ACTIVITY_FACTORS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  very_active: 1.725,
};

/** Fraction applied to daily burn. Negative = deficit. */
export const GOAL_ADJUSTMENT: Record<Goal, number> = {
  fat_loss: -0.15,
  muscle_gain: 0.075,
  strength: 0,
  pain_free: 0,
  habit: 0,
  performance: 0,
};

/** Absolute minimum daily calories, regardless of maths. Also never below BMR. */
export const CALORIE_FLOOR: Record<Sex, number> = {
  male: 1500,
  female: 1200,
};

export const DEFAULT_PROTEIN_G_PER_KG = 1.8;
export const DEFAULT_FAT_PCT = 0.27;
export const MIN_FAT_PCT = 0.2;

/** Mifflin-St Jeor: 10*kg + 6.25*cm - 5*age + 5 (male) / -161 (female). */
export function bmrMifflinStJeor(stats: BodyStats): number {
  const s = stats.sex === 'male' ? 5 : -161;
  return 10 * stats.weightKg + 6.25 * stats.heightCm - 5 * stats.ageYears + s;
}

/** BMI is informational only. It cannot tell muscle from fat and must not drive targets. */
export function bmi(stats: Pick<BodyStats, 'heightCm' | 'weightKg'>): number {
  const m = stats.heightCm / 100;
  return Math.round((stats.weightKg / (m * m)) * 10) / 10;
}

export interface DailyBurnInput {
  bmr: number;
  activity: ActivityLevel;
  /**
   * 14-day average of Garmin "total daily calories". When present (>= 7 days of data)
   * it replaces the activity factor.
   */
  garminAvgTotalKcal?: number | null;
}

export function dailyBurn(input: DailyBurnInput): { kcal: number; source: 'garmin' | 'activity_factor' } {
  if (input.garminAvgTotalKcal && input.garminAvgTotalKcal > input.bmr) {
    return { kcal: input.garminAvgTotalKcal, source: 'garmin' };
  }
  return { kcal: input.bmr * ACTIVITY_FACTORS[input.activity], source: 'activity_factor' };
}

export interface DailyTargetsInput {
  stats: BodyStats;
  activity: ActivityLevel;
  goal: Goal;
  garminAvgTotalKcal?: number | null;
  proteinGPerKg?: number;
  fatPct?: number;
}

export interface DailyTargetsResult {
  bmr: number;
  burnKcal: number;
  burnSource: 'garmin' | 'activity_factor';
  targets: MacroTargets;
  /** Human-readable steps, shown to the athlete as "the science behind it". */
  explanation: string[];
}

const round10 = (n: number) => Math.round(n / 10) * 10;

export function calculateDailyTargets(input: DailyTargetsInput): DailyTargetsResult {
  const proteinGPerKg = input.proteinGPerKg ?? DEFAULT_PROTEIN_G_PER_KG;
  const fatPct = Math.max(input.fatPct ?? DEFAULT_FAT_PCT, MIN_FAT_PCT);

  const bmr = bmrMifflinStJeor(input.stats);
  const burn = dailyBurn({ bmr, activity: input.activity, garminAvgTotalKcal: input.garminAvgTotalKcal });
  const adjusted = burn.kcal * (1 + GOAL_ADJUSTMENT[input.goal]);
  const floor = Math.max(bmr, CALORIE_FLOOR[input.stats.sex]);
  const kcal = round10(Math.max(adjusted, floor));

  const proteinG = Math.round(input.stats.weightKg * proteinGPerKg);
  const fatG = Math.round((kcal * fatPct) / 9);
  const carbsG = Math.max(0, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));

  const explanation = [
    `Resting energy (Mifflin-St Jeor): about ${Math.round(bmr)} kcal/day.`,
    burn.source === 'garmin'
      ? `Daily burn from your Garmin 14-day average: about ${Math.round(burn.kcal)} kcal.`
      : `Daily burn = resting energy x ${ACTIVITY_FACTORS[input.activity]} (${input.activity}): about ${Math.round(burn.kcal)} kcal.`,
    GOAL_ADJUSTMENT[input.goal] === 0
      ? `Goal "${input.goal}": eat at maintenance.`
      : `Goal "${input.goal}": ${Math.round(GOAL_ADJUSTMENT[input.goal] * 100)}% vs daily burn.`,
    adjusted < floor ? `Raised to the safety floor of ${Math.round(floor)} kcal.` : '',
    `Protein ${proteinGPerKg} g/kg = ${proteinG} g (ISSN: 1.4-2.0 g/kg suits most people who train).`,
    `Fat ${Math.round(fatPct * 100)}% of calories = ${fatG} g. Carbohydrate fills the rest = ${carbsG} g.`,
  ].filter(Boolean);

  return {
    bmr: Math.round(bmr),
    burnKcal: Math.round(burn.kcal),
    burnSource: burn.source,
    targets: { kcal, proteinG, carbsG, fatG },
    explanation,
  };
}

/**
 * Weekly recalibration: compare the actual 2-week weight trend with the expected one
 * and move calories by at most 10% per step.
 */
export function recalibrateKcal(params: {
  currentKcal: number;
  expectedKgPerWeek: number;
  actualKgPerWeek: number;
  maxStepPct?: number;
}): { kcal: number; changePct: number; reason: string } {
  const maxStep = params.maxStepPct ?? 0.1;
  const gap = params.actualKgPerWeek - params.expectedKgPerWeek; // + = gaining faster than planned
  // ~7700 kcal per kg of body mass; spread across 7 days.
  const dailyDelta = -(gap * 7700) / 7;
  const raw = dailyDelta / params.currentKcal;
  const changePct = Math.max(-maxStep, Math.min(maxStep, raw));
  const kcal = round10(params.currentKcal * (1 + changePct));
  const reason =
    Math.abs(changePct) < 0.02
      ? 'Weight trend is on track. No change.'
      : `Weight trend is ${gap > 0 ? 'above' : 'below'} plan by ${Math.abs(gap).toFixed(2)} kg/week, so calories move ${Math.round(changePct * 100)}%.`;
  return { kcal: Math.abs(changePct) < 0.02 ? params.currentKcal : kcal, changePct, reason };
}
