import { describe, expect, it } from 'vitest';
import {
  bmrMifflinStJeor,
  calculateDailyTargets,
  checkNutritionTargets,
  recalibrateKcal,
  splitIntoMeals,
  postWorkoutSlotForTime,
  DEFAULT_MEAL_HOURS,
} from '../src/index.js';

const example = { sex: 'male' as const, ageYears: 35, heightCm: 180, weightKg: 82 };

describe('nutrition engine', () => {
  it('matches the worked example in the project outline', () => {
    expect(bmrMifflinStJeor(example)).toBe(1775);
    const r = calculateDailyTargets({ stats: example, activity: 'moderate', goal: 'fat_loss' });
    expect(r.burnKcal).toBe(2751);
    expect(r.targets).toEqual({ kcal: 2340, proteinG: 148, carbsG: 280, fatG: 70 });
    expect(r.explanation.length).toBeGreaterThan(3);
  });

  it('prefers Garmin average burn when available', () => {
    const r = calculateDailyTargets({ stats: example, activity: 'sedentary', goal: 'strength', garminAvgTotalKcal: 2900 });
    expect(r.burnSource).toBe('garmin');
    expect(r.targets.kcal).toBe(2900);
  });

  it('never goes below the calorie floor', () => {
    const small = { sex: 'female' as const, ageYears: 60, heightCm: 150, weightKg: 45 };
    const r = calculateDailyTargets({ stats: small, activity: 'sedentary', goal: 'fat_loss' });
    expect(r.targets.kcal).toBeGreaterThanOrEqual(1200);
    expect(r.targets.kcal).toBeGreaterThanOrEqual(r.bmr);
  });

  it('caps recalibration at 10% per step', () => {
    const r = recalibrateKcal({ currentKcal: 2340, expectedKgPerWeek: -0.5, actualKgPerWeek: 0.5 });
    expect(r.changePct).toBeCloseTo(-0.1);
    expect(r.kcal).toBe(2110);
  });
});

describe('per-meal split', () => {
  const day = { kcal: 2340, proteinG: 148, carbsG: 280, fatG: 70 };

  it('splits 3 meals evenly when training time varies', () => {
    const meals = splitIntoMeals(day, { mealsPerDay: 3, dayType: 'training', postWorkoutSlot: null });
    expect(meals.map((m) => m.label)).toEqual(['Breakfast', 'Lunch', 'Dinner']);
    expect(meals.reduce((a, m) => a + m.proteinG, 0)).toBe(148);
    expect(meals.reduce((a, m) => a + m.carbsG, 0)).toBe(280);
    expect(meals.reduce((a, m) => a + m.fatG, 0)).toBe(70);
    expect(meals.every((m) => m.role === undefined)).toBe(true);
  });

  it('weights carbs around a known session and keeps totals exact', () => {
    const post = postWorkoutSlotForTime(18, DEFAULT_MEAL_HOURS[3]!); // session ends 18:00 -> dinner
    expect(post).toBe(2);
    const meals = splitIntoMeals(day, { mealsPerDay: 3, dayType: 'training', postWorkoutSlot: post });
    expect(meals[1]!.role).toBe('pre_workout');
    expect(meals[2]!.role).toBe('post_workout');
    expect(meals[2]!.carbsG).toBeGreaterThan(meals[0]!.carbsG);
    expect(meals[1]!.fatG).toBeLessThan(meals[0]!.fatG);
    expect(meals.reduce((a, m) => a + m.carbsG, 0)).toBe(280);
    expect(meals.reduce((a, m) => a + m.fatG, 0)).toBe(70);
  });

  // Daily macros are rounded, so 4/4/9 kcal per gram (148*4 + 280*4 + 70*9 = 2342) does not equal
  // the daily kcal target (2340). Meal kcal must still add up to the daily target exactly.
  it.each([
    ['rest day, 3 meals', 3, 'rest' as const, null],
    ['training, time unknown, 3 meals', 3, 'training' as const, null],
    ['training, post-workout dinner, 3 meals', 3, 'training' as const, 2],
    ['training, post-workout lunch, 4 meals', 4, 'training' as const, 1],
    ['rest day, 5 meals', 5, 'rest' as const, null],
  ])('meal kcal add up to the daily kcal exactly (%s)', (_label, n, dayType, post) => {
    const meals = splitIntoMeals(day, { mealsPerDay: n, dayType, postWorkoutSlot: post });
    expect(meals.reduce((a, m) => a + m.kcal, 0)).toBe(2340);
    expect(meals.reduce((a, m) => a + m.proteinG, 0)).toBe(148);
    // Each meal's kcal stays close to what its macros imply (within rounding).
    for (const m of meals) expect(Math.abs(m.kcal - (m.proteinG * 4 + m.carbsG * 4 + m.fatG * 9))).toBeLessThanOrEqual(5);
  });
});

describe('nutrition guardrails', () => {
  const ctx = { sex: 'male' as const, weightKg: 82, bmr: 1775, previousKcal: 2340 };

  it('accepts sane targets', () => {
    expect(checkNutritionTargets({ kcal: 2340, proteinG: 148, carbsG: 280, fatG: 70 }, ctx).ok).toBe(true);
  });

  it('rejects big jumps, low fat and below-floor', () => {
    const r = checkNutritionTargets({ kcal: 1600, proteinG: 148, carbsG: 200, fatG: 20 }, ctx);
    const codes = r.violations.map((v) => v.code);
    expect(codes).toEqual(expect.arrayContaining(['BELOW_CALORIE_FLOOR', 'CHANGE_TOO_LARGE', 'FAT_TOO_LOW']));
  });

  it('uses owner limits when given (15% step allowed)', () => {
    const cut = { kcal: 2000, proteinG: 148, carbsG: 216, fatG: 60 }; // -14.5%
    expect(checkNutritionTargets(cut, ctx).ok).toBe(false);
    expect(checkNutritionTargets(cut, { ...ctx, limits: { maxWeeklyChangePct: 0.15 } }).ok).toBe(true);
  });
});
