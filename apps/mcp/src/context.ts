import { effectiveLimits, parseOwnerLimits, type PlanContext, type WeekPlan, type PlannedSession } from '@steady/core';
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
        date: s.date,
        title: s.title,
        durationMin: s.duration_min,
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

  return {
    maxSessionsPerWeek: settings.days_per_week,
    // Allow a small buffer (owner limit, default 5 min) over the athlete's chosen session length.
    maxSessionMinutes: settings.session_minutes + effective.plan.sessionMinutesBuffer,
    previousWeek,
    lastLoads,
    excludedExerciseIds: [...excluded],
    weeksSinceDeload,
    coachPaused: state.paused,
    openHealthFlag: openFlags.length > 0,
    limits: limits.plan,
  };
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
