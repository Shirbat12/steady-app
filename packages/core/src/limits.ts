import { DEFAULT_PLAN_LIMITS, type PlanLimits } from './guardrails/plan.js';
import { DEFAULT_NUTRITION_LIMITS, type NutritionLimits } from './guardrails/nutrition.js';

/**
 * Owner-editable guardrail limits (settings.limits). The owner tunes how much freedom the
 * coach has; the coach can never change these. Values outside the bounds below are ignored
 * (the default stays) and reported, so a typo cannot silently switch a guardrail off.
 *
 * Shape of settings.limits: { plan?: Partial<PlanLimits>, nutrition?: Partial<NutritionLimits> }
 */

export interface Bound {
  min: number;
  max: number;
  /** Plain-language label for the Settings screen. */
  label: string;
}

export const LIMIT_BOUNDS: {
  plan: Record<keyof PlanLimits, Bound>;
  nutrition: Record<keyof NutritionLimits, Bound>;
} = {
  plan: {
    maxWeeklySetIncreasePct: { min: 0, max: 1, label: 'Max weekly increase in total strength sets (0.2 = +20%)' },
    maxLoadIncreasePct: { min: 0, max: 0.5, label: 'Max weight increase per exercise, percent (0.1 = +10%)' },
    maxLoadIncreaseKg: { min: 0, max: 50, label: 'Max weight increase per exercise, kg' },
    minRestDays: { min: 0, max: 7, label: 'Minimum easy days per week (rest, or yoga only)' },
    maxWeeksWithoutDeload: { min: 1, max: 52, label: 'Weeks before a deload reminder' },
    maxSetsPerMusclePerWeek: { min: 1, max: 60, label: 'Max sets per muscle group per week' },
    maxSetsPerSession: { min: 1, max: 80, label: 'Max sets per session' },
    sessionMinutesBuffer: { min: 0, max: 60, label: 'Minutes a session may exceed your session length' },
    maxSessionsPerDay: { min: 1, max: 4, label: 'Max sessions on one day' },
    maxHardRunsPerWeek: { min: 0, max: 7, label: 'Max hard runs per week (tempo, intervals, race)' },
    maxWeeklyRunKmIncreasePct: { min: 0, max: 1, label: 'Max weekly running distance increase (0.1 = +10%)' },
    maxLongRunIncreasePct: { min: 0, max: 0.5, label: 'Long run may grow by this share of the longest recent run (0.1 = +10%)' },
    maxLongRunIncreaseKm: { min: 0, max: 10, label: '...or by this many km, whichever is bigger' },
    longRunShareWarnPct: { min: 0.2, max: 1, label: 'Warn when the long run is more than this share of the week (0.6 = 60%)' },
    taperWeeks: { min: 0, max: 4, label: 'Weeks before a race to remind about tapering' },
    maxWeeklyMinutesIncreasePct: { min: 0, max: 2, label: 'Flag when total training time grows more than this over last week (0.3 = +30%)' },
  },
  nutrition: {
    maxWeeklyChangePct: { min: 0, max: 0.5, label: 'Max calorie change per step (0.1 = 10%)' },
    minProteinGPerKg: { min: 0.5, max: 4, label: 'Minimum protein, g per kg' },
    maxProteinGPerKg: { min: 0.5, max: 4, label: 'Maximum protein, g per kg' },
  },
};

export interface OwnerLimits {
  plan: Partial<PlanLimits>;
  nutrition: Partial<NutritionLimits>;
  /** Human-readable reasons for any ignored value. Empty when everything was valid. */
  problems: string[];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function parseGroup<K extends string>(
  group: string,
  raw: unknown,
  bounds: Record<K, Bound>,
  problems: string[],
): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  if (raw === undefined) return out;
  if (!isObject(raw)) {
    problems.push(`limits.${group} must be an object; ignored.`);
    return out;
  }
  for (const [key, value] of Object.entries(raw)) {
    const b = (bounds as Record<string, Bound>)[key];
    if (!b) {
      problems.push(`limits.${group}.${key} is not a known limit; ignored.`);
    } else if (typeof value !== 'number' || !Number.isFinite(value)) {
      problems.push(`limits.${group}.${key} must be a number; default kept.`);
    } else if (value < b.min || value > b.max) {
      problems.push(`limits.${group}.${key} = ${value} is outside ${b.min}-${b.max}; default kept.`);
    } else {
      out[key as K] = value;
    }
  }
  return out;
}

export function parseOwnerLimits(raw: unknown): OwnerLimits {
  const problems: string[] = [];
  if (raw == null) return { plan: {}, nutrition: {}, problems };
  if (!isObject(raw)) return { plan: {}, nutrition: {}, problems: ['limits must be an object; all defaults used.'] };

  for (const key of Object.keys(raw)) {
    if (key !== 'plan' && key !== 'nutrition') problems.push(`limits.${key} is not a known group; ignored.`);
  }
  const plan = parseGroup('plan', raw.plan, LIMIT_BOUNDS.plan, problems);
  const nutrition = parseGroup('nutrition', raw.nutrition, LIMIT_BOUNDS.nutrition, problems);

  const minP = nutrition.minProteinGPerKg ?? DEFAULT_NUTRITION_LIMITS.minProteinGPerKg;
  const maxP = nutrition.maxProteinGPerKg ?? DEFAULT_NUTRITION_LIMITS.maxProteinGPerKg;
  if (minP > maxP) {
    problems.push(`limits.nutrition.minProteinGPerKg (${minP}) is above maxProteinGPerKg (${maxP}); both defaults kept.`);
    delete nutrition.minProteinGPerKg;
    delete nutrition.maxProteinGPerKg;
  }
  return { plan, nutrition, problems };
}

/** Effective limits (defaults with valid owner overrides applied), for display and for the coach. */
export function effectiveLimits(owner: OwnerLimits): { plan: PlanLimits; nutrition: NutritionLimits } {
  return {
    plan: { ...DEFAULT_PLAN_LIMITS, ...owner.plan },
    nutrition: { ...DEFAULT_NUTRITION_LIMITS, ...owner.nutrition },
  };
}
