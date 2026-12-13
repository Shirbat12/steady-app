import type { CheckResult, Violation } from '../types.js';

/**
 * Plan guardrails. `checkPlan` runs inside the `check_plan` and `publish_week` tools.
 * Because the coach publishes on its own, a plan that fails here is never saved.
 */

export interface PlannedExercise {
  exerciseId: string;
  /** Primary muscle groups, from the exercise library. */
  muscleGroups: string[];
  sets: number;
  repMin: number;
  repMax: number;
  loadKg?: number | null;
}

export interface PlannedSession {
  /** ISO date, YYYY-MM-DD. */
  date: string;
  title: string;
  durationMin: number;
  exercises: PlannedExercise[];
}

export interface WeekPlan {
  /** ISO date of the Monday (or first day) of the week. */
  weekStart: string;
  isDeload?: boolean;
  sessions: PlannedSession[];
}

export interface PlanLimits {
  maxWeeklySetIncreasePct: number;
  maxLoadIncreasePct: number;
  maxLoadIncreaseKg: number;
  minRestDays: number;
  maxWeeksWithoutDeload: number;
  maxSetsPerMusclePerWeek: number;
  maxSetsPerSession: number;
  /** Minutes a session may run over the athlete's chosen session length. */
  sessionMinutesBuffer: number;
}

export const DEFAULT_PLAN_LIMITS: PlanLimits = {
  maxWeeklySetIncreasePct: 0.2,
  maxLoadIncreasePct: 0.1,
  maxLoadIncreaseKg: 5,
  minRestDays: 1,
  maxWeeksWithoutDeload: 6,
  maxSetsPerMusclePerWeek: 22,
  maxSetsPerSession: 30,
  sessionMinutesBuffer: 5,
};

export interface PlanContext {
  /** From Settings: training days per week. */
  maxSessionsPerWeek: number;
  /** From Settings: session length. */
  maxSessionMinutes: number;
  previousWeek?: WeekPlan | null;
  /** Heaviest recently completed working load per exercise. */
  lastLoads: Record<string, number>;
  /** Exercises excluded because of injuries or reported pain. */
  excludedExerciseIds: string[];
  weeksSinceDeload: number;
  coachPaused: boolean;
  openHealthFlag: boolean;
  limits?: Partial<PlanLimits>;
}

const DAY_MS = 86_400_000;

/** Smallest plate jump (2.5 kg) is always allowed; otherwise min(+10%, +5 kg). */
export function maxAllowedLoadIncrease(lastKg: number, limits: PlanLimits = DEFAULT_PLAN_LIMITS): number {
  return Math.max(2.5, Math.min(limits.maxLoadIncreaseKg, lastKg * limits.maxLoadIncreasePct));
}

export function totalSets(plan: WeekPlan): number {
  return plan.sessions.reduce((a, s) => a + s.exercises.reduce((b, e) => b + e.sets, 0), 0);
}

export function setsPerMuscle(plan: WeekPlan): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of plan.sessions) {
    for (const e of s.exercises) {
      for (const m of e.muscleGroups) out[m] = (out[m] ?? 0) + e.sets;
    }
  }
  return out;
}

export function checkPlan(plan: WeekPlan, ctx: PlanContext): CheckResult {
  const limits = { ...DEFAULT_PLAN_LIMITS, ...ctx.limits };
  const violations: Violation[] = [];
  const warnings: Violation[] = [];

  if (ctx.coachPaused) {
    violations.push({ code: 'COACH_PAUSED', message: 'The coach is paused after a red flag. Nothing can be published until the owner resumes it.' });
  }
  if (ctx.openHealthFlag) {
    violations.push({ code: 'HEALTH_GATE', message: 'An open health-screen flag requires medical clearance before training plans are published.' });
  }

  const start = Date.parse(plan.weekStart);
  if (Number.isNaN(start)) {
    violations.push({ code: 'BAD_WEEK_START', message: `weekStart "${plan.weekStart}" is not a valid ISO date.` });
  }

  const dates = new Set<string>();
  for (const s of plan.sessions) {
    const d = Date.parse(s.date);
    if (Number.isNaN(d) || d < start || d >= start + 7 * DAY_MS) {
      violations.push({ code: 'SESSION_OUTSIDE_WEEK', message: `Session "${s.title}" on ${s.date} is outside the week starting ${plan.weekStart}.` });
    }
    if (dates.has(s.date)) {
      warnings.push({ code: 'TWO_SESSIONS_ONE_DAY', message: `More than one session on ${s.date}.` });
    }
    dates.add(s.date);

    if (s.durationMin > ctx.maxSessionMinutes) {
      violations.push({ code: 'SESSION_TOO_LONG', message: `"${s.title}" is ${s.durationMin} min; the athlete's limit is ${ctx.maxSessionMinutes} min.` });
    }
    const sessionSets = s.exercises.reduce((a, e) => a + e.sets, 0);
    if (sessionSets > limits.maxSetsPerSession) {
      violations.push({ code: 'SESSION_TOO_MANY_SETS', message: `"${s.title}" has ${sessionSets} sets; limit ${limits.maxSetsPerSession}.` });
    }

    for (const e of s.exercises) {
      if (ctx.excludedExerciseIds.includes(e.exerciseId)) {
        violations.push({ code: 'EXCLUDED_EXERCISE', message: `Exercise ${e.exerciseId} is excluded (injury or pain report).`, detail: { exerciseId: e.exerciseId } });
      }
      if (e.repMin > e.repMax || e.sets < 1 || e.repMin < 1) {
        violations.push({ code: 'BAD_PRESCRIPTION', message: `Exercise ${e.exerciseId} has an invalid sets/reps prescription.` });
      }
      const last = ctx.lastLoads[e.exerciseId];
      if (e.loadKg != null && last != null && last > 0) {
        const inc = e.loadKg - last;
        if (inc > maxAllowedLoadIncrease(last, limits) + 1e-9) {
          violations.push({
            code: 'LOAD_JUMP_TOO_LARGE',
            message: `Exercise ${e.exerciseId}: ${last} kg to ${e.loadKg} kg is too big a jump (max +${Math.round(limits.maxLoadIncreasePct * 100)}% or +${limits.maxLoadIncreaseKg} kg; +2.5 kg always allowed).`,
            detail: { exerciseId: e.exerciseId, last, proposed: e.loadKg },
          });
        }
      }
    }
  }

  if (plan.sessions.length > ctx.maxSessionsPerWeek) {
    violations.push({ code: 'TOO_MANY_SESSIONS', message: `${plan.sessions.length} sessions planned; the athlete trains ${ctx.maxSessionsPerWeek} days a week.` });
  }
  const restDays = 7 - dates.size;
  if (restDays < limits.minRestDays) {
    violations.push({ code: 'NO_REST_DAY', message: `Only ${restDays} rest days; at least ${limits.minRestDays} required.` });
  }

  for (const [muscle, sets] of Object.entries(setsPerMuscle(plan))) {
    if (sets > limits.maxSetsPerMusclePerWeek) {
      violations.push({ code: 'MUSCLE_VOLUME_TOO_HIGH', message: `${muscle}: ${sets} sets this week; limit ${limits.maxSetsPerMusclePerWeek}.` });
    }
  }

  if (ctx.previousWeek && !plan.isDeload) {
    const prev = totalSets(ctx.previousWeek);
    const next = totalSets(plan);
    if (prev > 0 && (next - prev) / prev > limits.maxWeeklySetIncreasePct + 1e-9) {
      violations.push({
        code: 'WEEKLY_VOLUME_JUMP',
        message: `Weekly sets rise from ${prev} to ${next} (+${Math.round(((next - prev) / prev) * 100)}%); limit +${Math.round(limits.maxWeeklySetIncreasePct * 100)}%.`,
      });
    }
  }

  // Owner decision 2026-12-13: a reminder for the coach, never a block.
  if (!plan.isDeload && ctx.weeksSinceDeload >= limits.maxWeeksWithoutDeload) {
    warnings.push({ code: 'DELOAD_DUE', message: `${ctx.weeksSinceDeload} weeks since the last deload; consider making this week a deload (isDeload: true, about 40-50% fewer sets) unless recovery looks good.` });
  } else if (!plan.isDeload && ctx.weeksSinceDeload === limits.maxWeeksWithoutDeload - 1) {
    warnings.push({ code: 'DELOAD_NEXT_WEEK', message: 'A deload is due next week.' });
  }

  return { ok: violations.length === 0, violations, warnings };
}
