import { describe, expect, it } from 'vitest';
import { parseOwnerLimits, DEFAULT_PLAN_LIMITS, DEFAULT_NUTRITION_LIMITS, LIMIT_BOUNDS } from '../src/index.js';

describe('owner limits', () => {
  it('empty settings mean all defaults, no problems', () => {
    expect(parseOwnerLimits({})).toEqual({ plan: {}, nutrition: {}, problems: [] });
    expect(parseOwnerLimits(null)).toEqual({ plan: {}, nutrition: {}, problems: [] });
  });

  it('accepts valid values in both groups', () => {
    const r = parseOwnerLimits({
      plan: { maxWeeksWithoutDeload: 8, sessionMinutesBuffer: 10 },
      nutrition: { maxWeeklyChangePct: 0.15 },
    });
    expect(r.problems).toEqual([]);
    expect(r.plan).toEqual({ maxWeeksWithoutDeload: 8, sessionMinutesBuffer: 10 });
    expect(r.nutrition).toEqual({ maxWeeklyChangePct: 0.15 });
  });

  it('ignores out-of-range values and reports them, keeping the default', () => {
    const r = parseOwnerLimits({ plan: { maxSetsPerSession: 3000, minRestDays: -1 } });
    expect(r.plan).toEqual({});
    expect(r.problems).toHaveLength(2);
    expect(r.problems[0]).toMatch(/maxSetsPerSession/);
  });

  it('ignores unknown keys and non-numbers, and reports them', () => {
    const r = parseOwnerLimits({ plan: { maxSetsPerSesion: 20, maxSetsPerSession: '20' }, other: 1 });
    expect(r.plan).toEqual({});
    expect(r.problems).toHaveLength(3);
  });

  it('rejects a protein range where min is above max', () => {
    const r = parseOwnerLimits({ nutrition: { minProteinGPerKg: 2.2, maxProteinGPerKg: 1.8 } });
    expect(r.nutrition).toEqual({});
    expect(r.problems.join(' ')).toMatch(/minProteinGPerKg/);
  });

  it('has bounds for every default limit, and every default sits inside its bounds', () => {
    for (const [group, defaults] of [['plan', DEFAULT_PLAN_LIMITS], ['nutrition', DEFAULT_NUTRITION_LIMITS]] as const) {
      for (const [key, value] of Object.entries(defaults)) {
        const b = (LIMIT_BOUNDS[group] as Record<string, { min: number; max: number }>)[key];
        expect(b, `${group}.${key} has bounds`).toBeDefined();
        expect(value).toBeGreaterThanOrEqual(b!.min);
        expect(value).toBeLessThanOrEqual(b!.max);
      }
    }
  });
});
