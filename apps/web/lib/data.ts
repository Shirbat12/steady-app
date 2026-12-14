import {
  addIsoDays,
  normalizeExerciseName,
  parseOwnerLimits,
  type CurrentSession,
  type ImportExercise,
  type ReviewHistory,
  type SessionType,
} from '@steady/core';
import { athleteId, db, must } from './server';

/** One planned session as the app shows it. */
export interface SessionView {
  id: string;
  externalId: string | null;
  date: string;
  type: SessionType;
  title: string;
  durationMin: number;
  startTime: string | null;
  intensity: 'easy' | 'moderate' | 'hard' | null;
  notes: string | null;
  run: { kind: string; distanceKm: number; target: string | null; structure: string | null } | null;
  exercises: (ImportExercise & { exerciseId: string | null; cues: string[]; plannedId: string; weighted: boolean })[];
  status: 'planned' | 'done' | 'partial' | 'skipped' | 'moved';
  editedAt: string | null;
  /** 'import' (from Instinct) or 'manual' (added in Steady, e.g. a gym workout started on the spot). */
  source: string;
  log: WorkoutLogView | null;
}

export interface WorkoutLogView {
  id: string;
  startedAt: string;
  endedAt: string | null;
  distanceKm: number | null;
  durationMin: number | null;
  avgHr: number | null;
  rpe: number | null;
  feel: 'too_easy' | 'just_right' | 'too_hard' | null;
  notes: string | null;
}

const num = (v: unknown) => (v == null ? null : Number(v));

export const SESSION_SELECT =
  '*, planned_exercises(*, exercises(name, cues, equipment)), workout_logs(id, started_at, ended_at, distance_km, duration_min, avg_hr, rpe, overall_feel, notes)';

export function toSessionView(s: any): SessionView {
  const logs = [...(s.workout_logs ?? [])].sort((a: any, b: any) => b.started_at.localeCompare(a.started_at));
  const l = logs[0];
  return {
    id: s.id,
    externalId: s.external_id,
    date: s.date,
    type: s.type,
    title: s.title,
    durationMin: s.duration_min,
    startTime: s.planned_start ? String(s.planned_start).slice(0, 5) : null,
    intensity: s.intensity,
    notes: s.notes,
    run: s.type === 'run' && s.run_type && s.distance_km != null
      ? { kind: s.run_type, distanceKm: Number(s.distance_km), target: s.target_effort, structure: s.structure }
      : null,
    exercises: [...(s.planned_exercises ?? [])]
      .sort((a: any, b: any) => a.position - b.position)
      .map((e: any) => ({
        plannedId: e.id,
        exerciseId: e.exercise_id,
        cues: e.exercises?.cues ?? [],
        // Library equipment other than a band means a weight to choose; own exercises: unknown, assume yes.
        weighted: e.exercises ? (e.exercises.equipment ?? []).some((x: string) => x !== 'band') : true,
        // Same key order as core's ImportExercise, so imports compare equal.
        name: e.name ?? e.exercises?.name ?? e.exercise_id,
        sets: e.sets,
        repsMin: e.rep_min,
        repsMax: e.rep_max,
        durationS: e.duration_s,
        loadKg: num(e.load_kg),
        restS: e.rest_s,
        notes: e.notes,
      })),
    status: s.status,
    editedAt: s.edited_at,
    source: s.source,
    log: l
      ? {
          id: l.id,
          startedAt: l.started_at,
          endedAt: l.ended_at,
          distanceKm: num(l.distance_km),
          durationMin: l.duration_min,
          avgHr: l.avg_hr,
          rpe: l.rpe,
          feel: l.overall_feel,
          notes: l.notes,
        }
      : null,
  };
}

/** The confirmed (published) plan for the week starting `weekStart`. */
export async function loadWeek(weekStart: string): Promise<{ planId: string | null; summary: string | null; sessions: SessionView[] }> {
  const d = await db();
  const plan = must(
    await d.from('plans').select('id, summary').eq('athlete_id', athleteId()).eq('week_start', weekStart).eq('status', 'published').maybeSingle(),
    'plan',
  );
  if (!plan) return { planId: null, summary: null, sessions: [] };
  const rows = must(
    await d.from('planned_sessions').select(SESSION_SELECT).eq('plan_id', plan.id).order('date').order('position'),
    'sessions',
  ) as any[];
  return { planId: plan.id, summary: plan.summary, sessions: rows.map(toSessionView) };
}

export async function loadSession(id: string): Promise<SessionView | null> {
  const d = await db();
  const row = must(await d.from('planned_sessions').select(SESSION_SELECT).eq('id', id).eq('athlete_id', athleteId()).maybeSingle(), 'session');
  return row ? toSessionView(row) : null;
}

/** Sessions in the shape @steady/core compares an import against. */
export function toCurrent(s: SessionView): CurrentSession {
  return {
    dbId: s.id,
    externalId: s.externalId,
    date: s.date,
    type: s.type,
    title: s.title,
    durationMin: s.durationMin,
    startTime: s.startTime,
    intensity: s.intensity,
    notes: s.notes,
    run: s.run ? { kind: s.run.kind as any, distanceKm: s.run.distanceKm, target: s.run.target, structure: s.run.structure } : null,
    exercises: s.exercises.map(({ name, sets, repsMin, repsMax, durationS, loadKg, restS, notes }) => ({
      name, sets, repsMin, repsMax, durationS, loadKg, restS, notes,
    })),
    status: s.status,
    hasLog: s.log !== null,
    editedInSteady: s.editedAt !== null,
    manual: s.source === 'manual',
  };
}

/** What the "big jump" review flags compare against. */
export async function reviewHistory(weekStart: string): Promise<ReviewHistory> {
  const d = await db();
  const prevStart = addIsoDays(weekStart, -7);
  const from21 = addIsoDays(weekStart, -21);

  const prev = await loadWeek(prevStart);
  const plannedKm = prev.sessions.reduce((a, s) => a + (s.run?.distanceKm ?? 0), 0);
  const doneKm = prev.sessions.reduce((a, s) => a + (s.type === 'run' ? s.log?.distanceKm ?? 0 : 0), 0);
  const prevKm = doneKm > 0 ? doneKm : plannedKm;
  const prevMinutes = prev.sessions.reduce((a, s) => a + s.durationMin, 0);

  // Longest run in the 3 weeks before: logged runs, Garmin runs, and planned runs.
  const logged = must(
    await d.from('workout_logs').select('distance_km').eq('athlete_id', athleteId()).eq('type', 'run')
      .gte('started_at', from21).lt('started_at', weekStart).not('distance_km', 'is', null),
    'logged runs',
  ) as any[];
  const garmin = must(
    await d.from('garmin_activities').select('distance_m').eq('athlete_id', athleteId()).ilike('activity_type', '%run%')
      .gte('start_time', from21).lt('start_time', weekStart).not('distance_m', 'is', null),
    'garmin runs',
  ) as any[];
  const planned = must(
    await d.from('planned_sessions').select('distance_km, plans!inner(status)').eq('athlete_id', athleteId()).eq('type', 'run')
      .eq('plans.status', 'published').gte('date', from21).lt('date', weekStart),
    'planned runs',
  ) as any[];
  const longest = Math.max(0, ...logged.map((r) => Number(r.distance_km)), ...garmin.map((r) => Number(r.distance_m) / 1000), ...planned.map((r) => Number(r.distance_km)));

  // Heaviest working load per exercise name in the last 28 days.
  const sets = must(
    await d.from('set_logs').select('load_kg, exercise_name, exercises(name)').eq('athlete_id', athleteId()).eq('is_warmup', false)
      .gte('logged_at', addIsoDays(weekStart, -28)).not('load_kg', 'is', null),
    'set logs',
  ) as any[];
  const heaviestLoadKg: Record<string, number> = {};
  for (const s of sets) {
    const name = s.exercise_name ?? s.exercises?.name;
    if (!name) continue;
    const k = normalizeExerciseName(name);
    heaviestLoadKg[k] = Math.max(heaviestLoadKg[k] ?? 0, Number(s.load_kg));
  }

  return {
    previousWeekRunKm: prevKm > 0 ? Math.round(prevKm * 10) / 10 : null,
    longestRecentRunKm: longest > 0 ? Math.round(longest * 10) / 10 : null,
    previousWeekMinutes: prevMinutes > 0 ? prevMinutes : null,
    heaviestLoadKg,
  };
}

export async function ownerPlanLimits() {
  const d = await db();
  const s = must(await d.from('settings').select('limits').eq('athlete_id', athleteId()).single(), 'settings');
  return parseOwnerLimits(s?.limits).plan;
}
