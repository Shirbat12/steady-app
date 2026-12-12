import { CALORIE_FLOOR, MIN_FAT_PCT } from '../nutrition.js';
import type { CheckResult, MacroTargets, Sex, Violation } from '../types.js';

export interface NutritionGuardContext {
  sex: Sex;
  weightKg: number;
  bmr: number;
  /** Currently active daily kcal target, if any. */
  previousKcal?: number | null;
  /**
   * True when the athlete reported a history of disordered eating, is pregnant,
   * or is under 18. Numbers must then be hidden and a habits-based approach used.
   */
  atRisk: boolean;
  limits?: Partial<NutritionLimits>;
}

export interface NutritionLimits {
  maxWeeklyChangePct: number;
  minProteinGPerKg: number;
  maxProteinGPerKg: number;
}

export const DEFAULT_NUTRITION_LIMITS: NutritionLimits = {
  maxWeeklyChangePct: 0.1,
  minProteinGPerKg: 1.2,
  maxProteinGPerKg: 2.5,
};

/** Hard checks run server-side before any nutrition target is saved. */
export function checkNutritionTargets(t: MacroTargets, ctx: NutritionGuardContext): CheckResult {
  const limits = { ...DEFAULT_NUTRITION_LIMITS, ...ctx.limits };
  const violations: Violation[] = [];
  const warnings: Violation[] = [];

  if (ctx.atRisk) {
    violations.push({
      code: 'AT_RISK_NO_NUMBERS',
      message: 'This athlete is flagged at-risk: do not set calorie or macro numbers. Use habit-based guidance.',
    });
  }

  const floor = Math.max(ctx.bmr, CALORIE_FLOOR[ctx.sex]);
  if (t.kcal < floor) {
    violations.push({
      code: 'BELOW_CALORIE_FLOOR',
      message: `Calories ${t.kcal} are below the floor of ${Math.round(floor)} (max of BMR and the ${ctx.sex} floor).`,
      detail: { kcal: t.kcal, floor: Math.round(floor) },
    });
  }

  if (ctx.previousKcal && ctx.previousKcal > 0) {
    const change = (t.kcal - ctx.previousKcal) / ctx.previousKcal;
    if (Math.abs(change) > limits.maxWeeklyChangePct + 1e-9) {
      violations.push({
        code: 'CHANGE_TOO_LARGE',
        message: `Calories change ${Math.round(change * 100)}% vs current target; the limit is ±${Math.round(limits.maxWeeklyChangePct * 100)}% per step.`,
        detail: { previousKcal: ctx.previousKcal, kcal: t.kcal },
      });
    }
  }

  const fatPct = (t.fatG * 9) / t.kcal;
  if (fatPct < MIN_FAT_PCT - 1e-9) {
    violations.push({
      code: 'FAT_TOO_LOW',
      message: `Fat is ${Math.round(fatPct * 100)}% of calories; minimum is ${MIN_FAT_PCT * 100}%.`,
    });
  }

  const gPerKg = t.proteinG / ctx.weightKg;
  if (gPerKg < limits.minProteinGPerKg) {
    violations.push({ code: 'PROTEIN_TOO_LOW', message: `Protein ${gPerKg.toFixed(2)} g/kg is below ${limits.minProteinGPerKg}.` });
  } else if (gPerKg > limits.maxProteinGPerKg) {
    violations.push({ code: 'PROTEIN_TOO_HIGH', message: `Protein ${gPerKg.toFixed(2)} g/kg is above ${limits.maxProteinGPerKg}.` });
  }

  const macroKcal = t.proteinG * 4 + t.carbsG * 4 + t.fatG * 9;
  if (Math.abs(macroKcal - t.kcal) > t.kcal * 0.03) {
    warnings.push({
      code: 'MACROS_DONT_ADD_UP',
      message: `Macros add up to ${macroKcal} kcal but the target is ${t.kcal} kcal.`,
    });
  }

  return { ok: violations.length === 0, violations, warnings };
}
