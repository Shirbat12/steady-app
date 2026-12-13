import {
  effectiveLimits,
  parseOwnerLimits,
  weeklyRunKm,
  SESSION_TYPES,
  type PlanContext,
  type PlannedSession,
  type RunningContext,
  type SessionType,
  type WeekPlan,
} from '@steady/core';
import { addDays, athleteId, db, isoDate, must } from './db.js';

/** Snapshot of everything guardrails need about the athlete. */
export async function loadAthlete() {
  const [profile, settings, state, flags, injuries] = await Promise.all([
    db.from('profiles').select('*').eq('athlete_id', athleteId).single(),
    db.from('settings').select('*').eq('athlete_id', athleteId).single(),
    db.from('coach_state').select('*').eq('athlete_id', athleteId).single(),
    db.from('health_flags').select('*').eq('athlete_id', athleteId).eq('status', 'open'),
    db.from('injuries').select('*').eq('athlete_id', athleteId).eq('active', true),
  ]);
  const s = must(settings, 'settings') as any;
  // Owner-editable guardrail limits; invalid values fall back to defaults and are reported.
  const limits = parseOwnerLimits(s.limits);
  return {
    profile: must(profile, 'profile'),
    settings: s,
    state: must(state, 'coach_state'),
    openFlags: must(flags, 'health_flags') ?? [],
    injuries: must(injuries, 'injuries') ?? [],
    limits,
    effective: effectiveLimits(limits),
  };
}

export function ageFrom(birthDate: string | null): number | null {
  if (!birthDate) return null;
  const b = new Date(birthDate);
  const now = new Date();
  let age = now.getUTCFullYear() - b.getUTCFullYear();
  const m = now.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < b.getUTCDate())) age--;
  return age;
}

/** Refuse writes while the coach is paused (red flag) unless explicitly allowed. */
export async function assertCoachActive() {
  const { state } = await loadAthlete();
  if (state.paused) {
    throw new Error(
      `COACH_PAUSED: ${state.paused_reason ?? 'a red flag was raised'}. Only send_message (kind "chat"), mark_workout_reviewed and flag_concern are allowed until the owner resumes the coach.`,
    );
  }
}

/** Load a stored plan (any status) into the core WeekPlan shape. */
export async function loadWeekPlan(planId: string): Promise<{ plan: any; week: WeekPlan }> {
  const plan = must(
    await db.from('plans').select('*').eq('id', planId).eq('athlete_id', athleteId).single(),
    'plan',
  );
  const sessions = must(
    await db
      .from('planned_sessions')
      .select('*, planned_exercises(*, exercises(muscle_groups))')
      .eq('plan_id', planId)
      .order('date'),
    'planned_sessions',
  ) as any[];

  const week: WeekPlan = {
    weekStart: plan.week_start,
    isDeload: plan.is_deload,
    sessions: sessions.map(
      (s): PlannedSession => ({
        id: s.id,
        date: s.date,
        type: s.type,
        title: s.title,
        durationMin: s.duration_min,
        run: s.type === 'run' ? { runType: s.run_type, distanceKm: Number(s.distance_km) } : null,
        intensity: s.intensity,
        exercises: (s.planned_exercises ?? [])
          .sort((a: any, b: any) => a.position - b.position)
          .map((e: any) => ({
            exerciseId: e.exercise_id,
            muscleGroups: e.exercises?.muscle_groups ?? [],
            sets: e.sets,
            repMin: e.rep_min,
            repMax: e.rep_max,
            loadKg: e.load_kg == null ? null : Number(e.load_kg),
          })),
      }),
    ),
  };
  return { plan, week };
}

/** Build the guardrail context for a given week. */
export async function buildPlanContext(weekStart: string): Promise<PlanContext> {
  const { settings, state, openFlags, injuries, limits, effective } = await loadAthlete();

  // Previous published week (for the volume-jump rule).
  const prev = await db
    .from('plans')
    .select('id')
    .eq('athlete_id', athleteId)
    .eq('status', 'published')
    .eq('week_start', addDays(weekStart, -7))
    .maybeSingle();
  const previousWeek = prev.data ? (await loadWeekPlan(prev.data.id)).week : null;

  // Heaviest working load per exercise in the last 28 days.
  const since = addDays(isoDate(new Date()), -28);
  const sets = must(
    await db
      .from('set_logs')
      .select('exercise_id, load_kg, pain_flag, logged_at')
      .eq('athlete_id', athleteId)
      .eq('is_warmup', false)
      .gte('logged_at', since),
    'set_logs',
  ) as any[];
  const lastLoads: Record<string, number> = {};
  const painful = new Set<string>();
  const painSince = addDays(isoDate(new Date()), -14);
  for (const s of sets) {
    if (s.load_kg != null) lastLoads[s.exercise_id] = Math.max(lastLoads[s.exercise_id] ?? 0, Number(s.load_kg));
    if (s.pain_flag && s.logged_at >= painSince) painful.add(s.exercise_id);
  }

  const excluded = new Set<string>(painful);
  for (const inj of injuries) for (const id of inj.excluded_exercise_ids ?? []) excluded.add(id);

  // Consecutive published non-deload weeks before this one.
  const history = must(
    await db
      .from('plans')
      .select('week_start, is_deload')
      .eq('athlete_id', athleteId)
      .eq('status', 'published')
      .lt('week_start', weekStart)
      .order('week_start', { ascending: false })
      .limit(12),
    'plan history',
  ) as any[];
  let weeksSinceDeload = 0;
  for (const p of history) {
    if (p.is_deload) break;
    weeksSinceDeload++;
  }

  const buffer = effective.plan.sessionMinutesBuffer;
  const sessionMinutesByType: Partial<Record<SessionType, number>> = {};
  for (const [t, min] of Object.entries(settings.session_minutes_by_type ?? {})) {
    if (SESSION_TYPES.includes(t as SessionType) && typeof min === 'number' && min > 0) {
      sessionMinutesByType[t as SessionType] = min + buffer;
    }
  }

  return {
    maxSessionsPerWeek: settings.days_per_week,
    // Allow a small buffer (owner limit, default 5 min) over the athlete's chosen session length.
    maxSessionMinutes: settings.session_minutes + buffer,
    sessionMinutesByType,
    typeRanges: parseTypeRanges(settings.weekly_targets),
    running: await buildRunningContext(weekStart, previousWeek, settings),
    previousWeek,
    lastLoads,
    excludedExerciseIds: [...excluded],
    weeksSinceDeload,
    coachPaused: state.paused,
    openHealthFlag: openFlags.length > 0,
    limits: limits.plan,
  };
}

/** settings.weekly_targets -> { type: { min, max } }; ignores anything malformed. */
export function parseTypeRanges(raw: unknown): PlanContext['typeRanges'] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: NonNullable<PlanContext['typeRanges']> = {};
  for (const [t, r] of Object.entries(raw as Record<string, any>)) {
    if (!SESSION_TYPES.includes(t as SessionType) || !r || typeof r !== 'object') continue;
    const min = Number(r.min ?? 0);
    const max = Number(r.max ?? 14);
    if (Number.isFinite(min) && Number.isFinite(max) && min >= 0 && max >= min) out[t as SessionType] = { min, max };
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Running history for the running rules. Each value uses the first source that has data:
 * last week's published plan, then runs synced from Garmin, then the athlete's own estimate
 * from Settings (onboarding).
 */
async function buildRunningContext(weekStart: string, previousWeek: WeekPlan | null, settings: any): Promise<RunningContext> {
  const from21 = addDays(weekStart, -21);
  const from7 = addDays(weekStart, -7);

  const garmin = (must(
    await db
      .from('garmin_activities')
      .select('start_time, distance_m')
      .eq('athlete_id', athleteId)
      .ilike('activity_type', '%run%')
      .gte('start_time', from21)
      .lt('start_time', weekStart)
      .not('distance_m', 'is', null),
    'garmin runs',
  ) ?? []) as any[];
  const km = (r: any) => Number(r.distance_m) / 1000;

  const plannedPrev = previousWeek ? weeklyRunKm(previousWeek) : 0;
  const garminPrev = garmin.filter((r) => r.start_time >= from7).reduce((a, r) => a + km(r), 0);
  const previousWeekKm =
    plannedPrev > 0 ? plannedPrev
    : garminPrev > 0 ? Math.round(garminPrev * 10) / 10
    : settings.running_weekly_km != null ? Number(settings.running_weekly_km)
    : null;

  // Longest run in the last 3 weeks: synced runs and published planned runs.
  const planned = (must(
    await db
      .from('planned_sessions')
      .select('distance_km, plans!inner(status, week_start)')
      .eq('athlete_id', athleteId)
      .eq('type', 'run')
      .eq('plans.status', 'published')
      .gte('plans.week_start', from21)
      .lt('plans.week_start', weekStart),
    'planned runs',
  ) ?? []) as any[];
  const longest = Math.max(0, ...garmin.map(km), ...planned.map((p) => Number(p.distance_km)));
  const longestRecentRunKm =
    longest > 0 ? Math.round(longest * 10) / 10
    : settings.running_longest_km != null ? Number(settings.running_longest_km)
    : null;

  return { previousWeekKm, longestRecentRunKm, raceDate: settings.race_date ?? null };
}

/** Every coach write goes through here so the console can show it and offer Undo. */
export async function recordChange(c: {
  tool: string;
  entity: string;
  entityId?: string | null;
  action: 'create' | 'update' | 'publish' | 'delete';
  before?: unknown;
  after?: unknown;
  why: string;
  science?: string | null;
}) {
  must(
    await db.from('coach_changes').insert({
      athlete_id: athleteId,
      tool: c.tool,
      entity: c.entity,
      entity_id: c.entityId ?? null,
      action: c.action,
      before: c.before ?? null,
      after: c.after ?? null,
      why: c.why,
      science: c.science ?? null,
    }),
    'coach_changes',
  );
}
