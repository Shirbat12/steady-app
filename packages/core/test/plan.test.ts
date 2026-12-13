import { describe, expect, it } from 'vitest';
import { checkPlan, nextLoad, detectRedFlags, maxAllowedLoadIncrease, type WeekPlan, type PlanContext } from '../src/index.js';

const week: WeekPlan = {
  weekStart: '2026-12-14',
  sessions: [
    {
      date: '2026-12-14',
      title: 'Lower body strength',
      durationMin: 35,
      exercises: [
        { exerciseId: 'goblet_squat', muscleGroups: ['quads', 'glutes'], sets: 3, repMin: 8, repMax: 10, loadKg: 20 },
        { exerciseId: 'split_squat', muscleGroups: ['quads', 'glutes'], sets: 3, repMin: 8, repMax: 8, loadKg: 16 },
      ],
    },
    {
      date: '2026-12-16',
      title: 'Upper body',
      durationMin: 30,
      exercises: [{ exerciseId: 'db_bench', muscleGroups: ['chest', 'triceps'], sets: 3, repMin: 8, repMax: 12, loadKg: 18 }],
    },
  ],
};

const ctx: PlanContext = {
  maxSessionsPerWeek: 3,
  maxSessionMinutes: 45,
  previousWeek: null,
  lastLoads: { split_squat: 14, goblet_squat: 20 },
  excludedExerciseIds: [],
  weeksSinceDeload: 2,
  coachPaused: false,
  openHealthFlag: false,
};

describe('plan guardrails', () => {
  it('passes a sensible week', () => {
    const r = checkPlan(week, ctx);
    expect(r.violations).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it('always allows the smallest plate jump', () => {
    expect(maxAllowedLoadIncrease(14)).toBe(2.5);
    expect(maxAllowedLoadIncrease(100)).toBe(5);
  });

  it('blocks load jumps, excluded exercises and pauses', () => {
    const r = checkPlan(week, {
      ...ctx,
      lastLoads: { split_squat: 10 },
      excludedExerciseIds: ['db_bench'],
      coachPaused: true,
    });
    const codes = r.violations.map((v) => v.code);
    expect(codes).toEqual(expect.arrayContaining(['LOAD_JUMP_TOO_LARGE', 'EXCLUDED_EXERCISE', 'COACH_PAUSED']));
  });

  // Owner decision 2026-12-13: an overdue deload is a reminder for the coach, never a block.
  it('treats an overdue deload as a warning, not a violation', () => {
    const r = checkPlan(week, { ...ctx, weeksSinceDeload: 6 });
    expect(r.ok).toBe(true);
    expect(r.violations.map((v) => v.code)).not.toContain('DELOAD_DUE');
    expect(r.warnings.map((w) => w.code)).toContain('DELOAD_DUE');
  });

  it('uses owner limits when given', () => {
    const r = checkPlan(week, { ...ctx, limits: { maxSetsPerSession: 5 } });
    expect(r.violations.map((v) => v.code)).toContain('SESSION_TOO_MANY_SETS');
  });

  it('blocks too many sessions and missing rest days', () => {
    const daily: WeekPlan = {
      weekStart: '2026-12-14',
      sessions: Array.from({ length: 7 }, (_, i) => ({
        date: `2026-12-${String(14 + i).padStart(2, '0')}`,
        title: `Day ${i + 1}`,
        durationMin: 30,
        exercises: [{ exerciseId: 'plank', muscleGroups: ['core'], sets: 2, repMin: 1, repMax: 1 }],
      })),
    };
    const codes = checkPlan(daily, ctx).violations.map((v) => v.code);
    expect(codes).toEqual(expect.arrayContaining(['TOO_MANY_SESSIONS', 'NO_REST_DAY']));
  });
});

describe('progression', () => {
  it('increases after all sets hit the top without hard effort', () => {
    const d = nextLoad({
      repMin: 8,
      repMax: 8,
      incrementKg: 2,
      workingSets: [
        { reps: 8, loadKg: 14, effort: 'good' },
        { reps: 8, loadKg: 14, effort: 'easy' },
        { reps: 8, loadKg: 14, effort: 'good' },
      ],
    });
    expect(d.action).toBe('increase');
    expect(d.nextLoadKg).toBe(16);
    expect(d.science.length).toBeGreaterThan(20);
  });

  it('swaps on pain', () => {
    const d = nextLoad({ repMin: 8, repMax: 10, incrementKg: 2.5, workingSets: [{ reps: 6, loadKg: 40, painFlag: true }] });
    expect(d.action).toBe('swap');
  });
});

describe('red flags', () => {
  it('detects cardiac and injury phrases', () => {
    const cats = detectRedFlags('Felt chest pain on the bike and then a sharp pain in my knee').map((m) => m.category);
    expect(cats).toEqual(expect.arrayContaining(['cardiac', 'injury']));
  });
  it('ignores normal soreness', () => {
    expect(detectRedFlags('Legs are a bit sore from Tuesday, nothing major')).toEqual([]);
  });
  // Owner decision 2026-12-13: no eating-related detection (single-user app).
  it('does not flag eating-related phrases', () => {
    expect(detectRedFlags('I binged last night and skipped all meals today')).toEqual([]);
  });
  it('still flags pregnancy and mental health', () => {
    const cats = detectRedFlags("I'm pregnant and some days I want to die").map((m) => m.category);
    expect(cats).toEqual(expect.arrayContaining(['pregnancy', 'mental_health']));
  });
});
