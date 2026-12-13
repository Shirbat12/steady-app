import { describe, expect, it } from 'vitest';
import { checkPlan, weeklyRunKm, type PlanContext, type PlannedSession, type WeekPlan } from '../src/index.js';

// Owner's typical week (2026-12-13): runs 3-4 (race prep), pilates 2-4, yoga 1-2, starting strength.
const strength = (date: string): PlannedSession => ({
  date, type: 'strength', title: 'Strength', durationMin: 45,
  exercises: [{ exerciseId: 'goblet_squat', muscleGroups: ['quads', 'glutes'], sets: 3, repMin: 8, repMax: 12 }],
});
const run = (date: string, runType: NonNullable<PlannedSession['run']>['runType'], distanceKm: number, durationMin: number): PlannedSession => ({
  date, type: 'run', title: `${runType} run`, durationMin, exercises: [], run: { runType, distanceKm },
});
const pilates = (date: string, durationMin = 50): PlannedSession => ({ date, type: 'pilates', title: 'Pilates', durationMin, exercises: [], intensity: 'moderate' });
const yoga = (date: string): PlannedSession => ({ date, type: 'yoga', title: 'Yoga', durationMin: 60, exercises: [], intensity: 'easy' });

const baseWeek = (): WeekPlan => ({
  weekStart: '2026-12-14',
  sessions: [
    pilates('2026-12-14'), run('2026-12-14', 'easy', 5, 35),
    strength('2026-12-15'),
    run('2026-12-16', 'intervals', 6, 45),
    pilates('2026-12-17'),
    run('2026-12-18', 'easy', 5, 35),
    run('2026-12-19', 'long', 12, 80),
    yoga('2026-12-20'),
  ],
});

const ctx: PlanContext = {
  maxSessionsPerWeek: 7, // training days
  maxSessionMinutes: 45,
  sessionMinutesByType: { run: 120, pilates: 60, yoga: 75, strength: 60 },
  typeRanges: { run: { min: 3, max: 4 }, pilates: { min: 2, max: 4 }, yoga: { min: 1, max: 2 }, strength: { min: 0, max: 2 } },
  running: { previousWeekKm: 26, longestRecentRunKm: 12, raceDate: null },
  previousWeek: null,
  lastLoads: {},
  excludedExerciseIds: [],
  weeksSinceDeload: 1,
  coachPaused: false,
  openHealthFlag: false,
};

const codes = (r: { violations: { code: string }[] }) => r.violations.map((v) => v.code);
const warns = (r: { warnings: { code: string }[] }) => r.warnings.map((w) => w.code);
const replace = (w: WeekPlan, i: number, s: PlannedSession): WeekPlan => ({ ...w, sessions: w.sessions.map((x, j) => (j === i ? s : x)) });

describe('multi-sport week', () => {
  it('passes the owner\'s typical week (8 sessions, 2 on Monday, Sunday yoga as the easy day)', () => {
    const r = checkPlan(baseWeek(), ctx);
    expect(r.violations).toEqual([]);
    expect(r.ok).toBe(true);
    expect(weeklyRunKm(baseWeek())).toBe(28);
  });

  it('enforces each type\'s weekly maximum, and warns below the minimum', () => {
    const fiveRuns = { ...baseWeek(), sessions: [...baseWeek().sessions, run('2026-12-17', 'easy', 2, 20)] };
    expect(codes(checkPlan(fiveRuns, { ...ctx, running: { ...ctx.running!, previousWeekKm: 30 } }))).toContain('TYPE_ABOVE_RANGE');
    const noYoga = replace(baseWeek(), 7, pilates('2026-12-20'));
    const r = checkPlan(noYoga, ctx);
    expect(warns(r)).toContain('TYPE_BELOW_RANGE');
    expect(codes(r)).not.toContain('TYPE_BELOW_RANGE');
  });

  it('allows 2 sessions a day but not 3', () => {
    const three = { ...baseWeek(), sessions: [...baseWeek().sessions, yoga('2026-12-14')] };
    expect(codes(checkPlan(three, ctx))).toContain('TOO_MANY_SESSIONS_ONE_DAY');
  });

  it('needs at least one easy day (rest, or yoga only)', () => {
    const noEasy = replace(baseWeek(), 7, pilates('2026-12-20'));
    expect(codes(checkPlan(noEasy, ctx))).toContain('NO_REST_DAY');
  });

  it('limits hard runs to 2 a week and never on consecutive days', () => {
    const backToBack = replace(baseWeek(), 2, run('2026-12-15', 'tempo', 5, 35));
    expect(codes(checkPlan(backToBack, ctx))).toContain('HARD_RUNS_BACK_TO_BACK');
    const threeHard = replace(replace(baseWeek(), 1, run('2026-12-14', 'tempo', 5, 35)), 5, run('2026-12-18', 'intervals', 5, 40));
    expect(codes(checkPlan(threeHard, ctx))).toContain('TOO_MANY_HARD_RUNS');
  });

  it('caps the weekly running distance increase at +10%', () => {
    expect(codes(checkPlan(baseWeek(), { ...ctx, running: { ...ctx.running!, previousWeekKm: 20 } }))).toContain('RUN_VOLUME_JUMP');
    expect(codes(checkPlan(baseWeek(), { ...ctx, running: { ...ctx.running!, previousWeekKm: null } }))).not.toContain('RUN_VOLUME_JUMP');
  });

  it('caps long-run growth at the bigger of +10% or +1.5 km over the longest recent run', () => {
    const withLong = (km: number, longest: number) =>
      checkPlan(replace(baseWeek(), 6, run('2026-12-19', 'long', km, 100)), { ...ctx, running: { previousWeekKm: null, longestRecentRunKm: longest, raceDate: null } });
    expect(codes(withLong(13.5, 12))).not.toContain('LONG_RUN_JUMP'); // +1.5 km
    expect(codes(withLong(14, 12))).toContain('LONG_RUN_JUMP');
    expect(codes(withLong(22, 20))).not.toContain('LONG_RUN_JUMP'); // +10%
    expect(codes(withLong(22.5, 20))).toContain('LONG_RUN_JUMP');
  });

  it('only warns when the long run is over 60% of the week\'s running', () => {
    const lopsided: WeekPlan = { weekStart: '2026-12-14', sessions: [run('2026-12-15', 'easy', 5, 35), run('2026-12-17', 'easy', 3, 25), run('2026-12-19', 'long', 13, 90)] };
    const r = checkPlan(lopsided, { ...ctx, typeRanges: undefined, running: { previousWeekKm: null, longestRecentRunKm: 12, raceDate: null } });
    expect(warns(r)).toContain('LONG_RUN_SHARE');
    expect(codes(r)).not.toContain('LONG_RUN_SHARE');
  });

  it('warns to taper in the last 2 weeks before a race unless running volume drops', () => {
    const raceSoon = { ...ctx, running: { previousWeekKm: 28, longestRecentRunKm: 12, raceDate: '2026-12-26' } };
    expect(warns(checkPlan(baseWeek(), raceSoon))).toContain('TAPER_DUE');
    const lighter = replace(baseWeek(), 6, run('2026-12-19', 'long', 6, 40)); // 22 km vs 28
    expect(warns(checkPlan(lighter, raceSoon))).not.toContain('TAPER_DUE');
    expect(warns(checkPlan(baseWeek(), { ...raceSoon, running: { ...raceSoon.running, raceDate: '2027-03-01' } }))).not.toContain('TAPER_DUE');
  });

  it('uses the session length for each type', () => {
    expect(codes(checkPlan(baseWeek(), ctx))).not.toContain('SESSION_TOO_LONG'); // 80-min long run is fine for runs
    expect(codes(checkPlan(replace(baseWeek(), 0, pilates('2026-12-14', 70)), ctx))).toContain('SESSION_TOO_LONG');
  });

  it('rejects malformed sessions: runs need a distance, strength needs exercises, others have none', () => {
    const noDistance = replace(baseWeek(), 1, { ...run('2026-12-14', 'easy', 5, 35), run: { runType: 'easy', distanceKm: 0 } });
    expect(codes(checkPlan(noDistance, ctx))).toContain('BAD_SESSION');
    const emptyStrength = replace(baseWeek(), 2, { ...strength('2026-12-15'), exercises: [] });
    expect(codes(checkPlan(emptyStrength, ctx))).toContain('BAD_SESSION');
    const yogaWithSets = replace(baseWeek(), 7, { ...yoga('2026-12-20'), exercises: strength('2026-12-20').exercises });
    expect(codes(checkPlan(yogaWithSets, ctx))).toContain('BAD_SESSION');
  });

  it('owner limits change the running rules', () => {
    const relaxed = { ...ctx, running: { ...ctx.running!, previousWeekKm: 20 }, limits: { maxWeeklyRunKmIncreasePct: 0.5 } };
    expect(codes(checkPlan(baseWeek(), relaxed))).not.toContain('RUN_VOLUME_JUMP');
  });
});
