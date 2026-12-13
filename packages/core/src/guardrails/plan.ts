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

/**
 * Session types (owner decision 2026-12-13). Strength sessions carry exercises; runs carry a
 * run spec; pilates and yoga are scheduled and counted only (classes or own routine).
 */
export type SessionType = 'strength' | 'run' | 'pilates' | 'yoga';
export const SESSION_TYPES: SessionType[] = ['strength', 'run', 'pilates', 'yoga'];

export type RunType = 'easy' | 'recovery' | 'long' | 'tempo' | 'intervals' | 'race';
/** Runs that count as hard sessions for spacing and weekly limits. */
export const HARD_RUN_TYPES: RunType[] = ['tempo', 'intervals', 'race'];

export interface RunSpec {
  runType: RunType;
  /** Total distance including warm-up and cool-down. Required: it drives the volume rules. */
  distanceKm: number;
}

export type Intensity = 'easy' | 'moderate' | 'hard';

export interface PlannedSession {
  /** Database id, when the session is already stored. */
  id?: string;
  /** ISO date, YYYY-MM-DD. */
  date: string;
  /** Defaults to 'strength' when absent (plans drafted before session types existed). */
  type?: SessionType;
  title: string;
  durationMin: number;
  /** Strength only; empty for other types. */
  exercises: PlannedExercise[];
  /** Runs only. */
  run?: RunSpec | null;
  /** Pilates and yoga (optional for others). */
  intensity?: Intensity | null;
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
  maxSessionsPerDay: number;
  maxHardRunsPerWeek: number;
  maxWeeklyRunKmIncreasePct: number;
  /** Long run may grow by the bigger of these two over the longest run in the last 3 weeks. */
  maxLongRunIncreasePct: number;
  maxLongRunIncreaseKm: number;
  /** Warning (not a block) when the long run is more than this share of the week's running. */
  longRunShareWarnPct: number;
  /** Warn to taper when the race is within this many weeks of the plan's week. */
  taperWeeks: number;
  /** Review flag on import when total planned minutes grow more than this over last week. */
  maxWeeklyMinutesIncreasePct: number;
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
  maxSessionsPerDay: 2,
  maxHardRunsPerWeek: 2,
  maxWeeklyRunKmIncreasePct: 0.1,
  maxLongRunIncreasePct: 0.1,
  maxLongRunIncreaseKm: 1.5,
  longRunShareWarnPct: 0.6,
  taperWeeks: 2,
  maxWeeklyMinutesIncreasePct: 0.3,
};

export interface RunningContext {
  /** Running km last week (published plan, else synced runs, else the athlete's own estimate). */
  previousWeekKm: number | null;
  /** Longest run in the last 3 weeks (synced, planned, or the athlete's estimate). */
  longestRecentRunKm: number | null;
  /** Goal race date, YYYY-MM-DD. */
  raceDate: string | null;
}

export interface PlanContext {
  /** From Settings: training days per week (days with any session). */
  maxSessionsPerWeek: number;
  /** From Settings: session length (incl. buffer). Fallback for types without their own length. */
  maxSessionMinutes: number;
  /** From Settings: session length per type (incl. buffer). */
  sessionMinutesByType?: Partial<Record<SessionType, number>>;
  /** From Settings: sessions per week per type. Above max = violation, below min = warning. */
  typeRanges?: Partial<Record<SessionType, { min: number; max: number }>>;
  running?: RunningContext | null;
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

export const sessionType = (s: PlannedSession): SessionType => s.type ?? 'strength';

const runs = (plan: WeekPlan) => plan.sessions.filter((s) => sessionType(s) === 'run' && s.run);

/** Planned running distance for the week, km (rounded to 0.1). */
export function weeklyRunKm(plan: WeekPlan): number {
  return Math.round(runs(plan).reduce((a, s) => a + (s.run?.distanceKm ?? 0), 0) * 10) / 10;
}

/** Largest allowed long run given the longest recent run: the bigger of +pct or +km. */
export function maxAllowedLongRunKm(longestKm: number, limits: PlanLimits = DEFAULT_PLAN_LIMITS): number {
  return Math.max(longestKm * (1 + limits.maxLongRunIncreasePct), longestKm + limits.maxLongRunIncreaseKm);
}

/** A day counts as easy when it has no session, or only yoga. */
const isEasyDaySessions = (sessions: PlannedSession[]) => sessions.every((s) => sessionType(s) === 'yoga');

function checkSessionShape(s: PlannedSession): string | null {
  const t = sessionType(s);
  if (t === 'strength' && s.exercises.length === 0) return 'a strength session needs at least one exercise';
  if (t !== 'strength' && s.exercises.length > 0) return `a ${t} session has no exercise list (only strength sessions do)`;
  if (t === 'run' && !(s.run && s.run.distanceKm > 0)) return 'a run needs a run type and a distance in km';
  if (t !== 'run' && s.run) return `only runs have run details, not ${t}`;
  return null;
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

  const byDate = new Map<string, PlannedSession[]>();
  for (const s of plan.sessions) {
    const d = Date.parse(s.date);
    if (Number.isNaN(d) || d < start || d >= start + 7 * DAY_MS) {
      violations.push({ code: 'SESSION_OUTSIDE_WEEK', message: `Session "${s.title}" on ${s.date} is outside the week starting ${plan.weekStart}.` });
    }
    byDate.set(s.date, [...(byDate.get(s.date) ?? []), s]);

    const shape = checkSessionShape(s);
    if (shape) violations.push({ code: 'BAD_SESSION', message: `"${s.title}" on ${s.date}: ${shape}.` });

    const t = sessionType(s);
    const maxMin = ctx.sessionMinutesByType?.[t] ?? ctx.maxSessionMinutes;
    if (s.durationMin > maxMin) {
      violations.push({ code: 'SESSION_TOO_LONG', message: `"${s.title}" is ${s.durationMin} min; the athlete's limit for ${t} is ${maxMin} min.` });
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

  // Days and recovery. A training day is a day with any session; an easy day has no session
  // or only yoga. Up to maxSessionsPerDay sessions share a day (e.g. pilates + easy run).
  const trainingDays = byDate.size;
  if (trainingDays > ctx.maxSessionsPerWeek) {
    violations.push({ code: 'TOO_MANY_SESSIONS', message: `${trainingDays} training days planned; the athlete trains ${ctx.maxSessionsPerWeek} days a week.` });
  }
  for (const [date, list] of byDate) {
    if (list.length > limits.maxSessionsPerDay) {
      violations.push({ code: 'TOO_MANY_SESSIONS_ONE_DAY', message: `${list.length} sessions on ${date}; limit ${limits.maxSessionsPerDay}.` });
    }
  }
  const easyDays = 7 - trainingDays + [...byDate.values()].filter(isEasyDaySessions).length;
  if (easyDays < limits.minRestDays) {
    violations.push({ code: 'NO_REST_DAY', message: `Only ${easyDays} easy days (rest, or yoga only); at least ${limits.minRestDays} required.` });
  }

  // Sessions per type, against the athlete's weekly ranges.
  if (ctx.typeRanges) {
    for (const t of SESSION_TYPES) {
      const range = ctx.typeRanges[t];
      if (!range) continue;
      const n = plan.sessions.filter((s) => sessionType(s) === t).length;
      if (n > range.max) {
        violations.push({ code: 'TYPE_ABOVE_RANGE', message: `${n} ${t} sessions; the athlete wants at most ${range.max}.`, detail: { type: t, count: n, max: range.max } });
      } else if (n < range.min) {
        warnings.push({ code: 'TYPE_BELOW_RANGE', message: `${n} ${t} sessions; the athlete usually does at least ${range.min}.`, detail: { type: t, count: n, min: range.min } });
      }
    }
  }

  checkRunning(plan, ctx, limits, violations, warnings);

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

/** Running rules: hard-run count and spacing, weekly distance, long run, taper. */
function checkRunning(plan: WeekPlan, ctx: PlanContext, limits: PlanLimits, violations: Violation[], warnings: Violation[]) {
  const weekRuns = runs(plan);
  if (weekRuns.length === 0) return;

  const hard = weekRuns.filter((s) => HARD_RUN_TYPES.includes(s.run!.runType)).sort((a, b) => a.date.localeCompare(b.date));
  if (hard.length > limits.maxHardRunsPerWeek) {
    violations.push({ code: 'TOO_MANY_HARD_RUNS', message: `${hard.length} hard runs (tempo, intervals, race); limit ${limits.maxHardRunsPerWeek} a week.` });
  }
  for (let i = 1; i < hard.length; i++) {
    const gap = (Date.parse(hard[i]!.date) - Date.parse(hard[i - 1]!.date)) / DAY_MS;
    if (gap < 2) {
      violations.push({ code: 'HARD_RUNS_BACK_TO_BACK', message: `Hard runs on ${hard[i - 1]!.date} and ${hard[i]!.date}; leave at least one easier day between them.` });
    }
  }

  const km = weeklyRunKm(plan);
  const prevKm = ctx.running?.previousWeekKm ?? null;
  if (prevKm != null && prevKm > 0 && !plan.isDeload) {
    const allowed = prevKm * (1 + limits.maxWeeklyRunKmIncreasePct);
    if (km > allowed + 1e-9) {
      violations.push({
        code: 'RUN_VOLUME_JUMP',
        message: `Running rises from ${prevKm} km to ${km} km a week; limit +${Math.round(limits.maxWeeklyRunKmIncreasePct * 100)}% (${Math.round(allowed * 10) / 10} km).`,
        detail: { previousWeekKm: prevKm, km },
      });
    }
  }

  const longest = Math.max(...weekRuns.map((s) => s.run!.distanceKm));
  const recent = ctx.running?.longestRecentRunKm ?? null;
  if (recent != null && recent > 0) {
    const allowed = maxAllowedLongRunKm(recent, limits);
    if (longest > allowed + 1e-9) {
      violations.push({
        code: 'LONG_RUN_JUMP',
        message: `Longest run ${longest} km vs ${recent} km in the last 3 weeks; max ${Math.round(allowed * 10) / 10} km (+${Math.round(limits.maxLongRunIncreasePct * 100)}% or +${limits.maxLongRunIncreaseKm} km).`,
        detail: { longestRecentRunKm: recent, proposedKm: longest },
      });
    }
  }
  if (weekRuns.length >= 2 && km > 0 && longest / km > limits.longRunShareWarnPct + 1e-9) {
    warnings.push({ code: 'LONG_RUN_SHARE', message: `The long run is ${Math.round((longest / km) * 100)}% of this week's ${km} km; consider a bit more easy running in the week.` });
  }

  const race = ctx.running?.raceDate;
  if (race) {
    const daysToRace = (Date.parse(race) - Date.parse(plan.weekStart)) / DAY_MS;
    if (daysToRace >= 0 && daysToRace < limits.taperWeeks * 7 && prevKm != null && km > prevKm * 0.9) {
      warnings.push({ code: 'TAPER_DUE', message: `Race on ${race}: step running volume down (about 20-40% vs last week's ${prevKm} km) while keeping some race-pace work.` });
    }
  }
}
