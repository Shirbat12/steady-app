'use server';

import { redirect } from 'next/navigation';
import { athleteId, db, mondayOf, must, today } from '@/lib/server';

const MAX_EXERCISES = 15;

/**
 * Start a gym workout on the spot (not planned by Instinct). It is stored as a session added by
 * the owner (source 'manual'), so an import never matches, replaces or removes it.
 */
export async function startGymWorkout(_prev: string | null, form: FormData): Promise<string | null> {
  const d = await db();
  const ids = form.getAll('exercise').map(String).filter(Boolean);
  const custom = form.getAll('custom').map((v) => String(v).trim()).filter(Boolean);
  if (ids.length + custom.length === 0) return 'Pick at least one exercise.';
  if (ids.length + custom.length > MAX_EXERCISES) return `Up to ${MAX_EXERCISES} exercises.`;
  if (custom.some((n) => n.length > 80)) return 'Exercise names: up to 80 characters.';
  const title = String(form.get('title') ?? '').trim().slice(0, 80) || 'Gym workout';

  const library = ids.length
    ? (must(await d.from('exercises').select('id, name, is_timed').in('id', ids), 'exercises') as { id: string; name: string; is_timed: boolean }[])
    : [];
  if (library.length !== new Set(ids).size) return 'Unknown exercise in the list.';

  const date = today();
  const weekStart = mondayOf(date);
  let plan = must(
    await d.from('plans').select('id').eq('athlete_id', athleteId()).eq('week_start', weekStart).eq('status', 'published').maybeSingle(),
    'plan',
  );
  if (!plan) {
    plan = must(
      await d.from('plans').insert({ athlete_id: athleteId(), week_start: weekStart, status: 'published', source: 'manual', published_at: new Date().toISOString() })
        .select('id').single(),
      'new plan',
    );
  }

  const session = must(
    await d.from('planned_sessions').insert({
      plan_id: plan!.id, athlete_id: athleteId(), date, type: 'strength', title, duration_min: 60, source: 'manual', position: 99,
    }).select('id').single(),
    'new session',
  );

  // Keep the order the owner picked them in: library ids as listed, then own names.
  const rows = [
    ...ids.map((id) => library.find((e) => e.id === id)!).map((e) => ({ exercise_id: e.id, name: e.name, timed: e.is_timed })),
    ...custom.map((name) => ({ exercise_id: null, name, timed: false })),
  ].map((e, position) => ({
    session_id: session!.id, exercise_id: e.exercise_id, name: e.name, position, sets: 3, rest_s: 90,
    ...(e.timed ? { duration_s: 30 } : { rep_min: 8, rep_max: 12 }),
  }));
  must(await d.from('planned_exercises').insert(rows), 'exercises');
  must(
    await d.from('workout_logs').insert({ athlete_id: athleteId(), planned_session_id: session!.id, started_at: new Date().toISOString(), type: 'strength', source: 'app' }),
    'start',
  );
  redirect(`/session/${session!.id}/log`);
}

const QUICK_TYPES = ['run', 'pilates', 'yoga'] as const;
const RUN_KINDS = ['easy', 'recovery', 'long', 'tempo', 'intervals', 'race'] as const;
const FEELS = ['too_easy', 'just_right', 'too_hard'] as const;

function num(form: FormData, name: string, min: number, max: number, int = false): number | null {
  const raw = String(form.get(name) ?? '').trim().replace(',', '.');
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) throw new Error(`${name.replace('_', ' ')} must be between ${min} and ${max}`);
  return n;
}

/**
 * Log a run, Pilates or yoga that was not in the plan: it becomes a done session added by the
 * owner (source 'manual'), with what was done and how it felt. Imports never replace it.
 */
export async function logUnplannedWorkout(_prev: string | null, form: FormData): Promise<string | null> {
  let id: string;
  try {
    const type = String(form.get('type')) as (typeof QUICK_TYPES)[number];
    if (!QUICK_TYPES.includes(type)) return 'Choose run, Pilates or yoga.';
    const date = String(form.get('date') ?? '');
    const t = today();
    const earliest = new Date(Date.parse(`${t}T00:00:00Z`) - 60 * 86_400_000).toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > t || date < earliest) {
      return 'Date: today or up to 60 days back.';
    }
    const duration = num(form, 'duration_min', 1, 600, true);
    if (!duration) return 'How long was it (minutes)?';
    const distance = type === 'run' ? num(form, 'distance_km', 0.1, 100) : null;
    if (type === 'run' && !distance) return 'How far did you run (km)?';
    const kind = String(form.get('kind') ?? 'easy');
    if (type === 'run' && !RUN_KINDS.includes(kind as any)) return 'Choose the kind of run.';
    const feel = String(form.get('feel') ?? '');
    const title = String(form.get('title') ?? '').trim().slice(0, 80) || { run: 'Run', pilates: 'Pilates', yoga: 'Yoga' }[type];

    const d = await db();
    const weekStart = mondayOf(date);
    let plan = must(await d.from('plans').select('id').eq('athlete_id', athleteId()).eq('week_start', weekStart).eq('status', 'published').maybeSingle(), 'plan');
    if (!plan) {
      plan = must(await d.from('plans').insert({ athlete_id: athleteId(), week_start: weekStart, status: 'published', source: 'manual', published_at: new Date().toISOString() }).select('id').single(), 'new plan');
    }
    const session = must(await d.from('planned_sessions').insert({
      plan_id: plan!.id, athlete_id: athleteId(), date, type, title, duration_min: Math.min(300, Math.max(5, duration)), source: 'manual', status: 'done', position: 99,
      ...(type === 'run' ? { run_type: kind, distance_km: Math.min(60, distance!) } : {}),
    }).select('id').single(), 'new session');
    const at = new Date(`${date}T12:00:00Z`).toISOString();
    must(await d.from('workout_logs').insert({
      athlete_id: athleteId(), planned_session_id: session!.id, started_at: at, ended_at: at, type, source: 'app',
      distance_km: distance, duration_min: duration, avg_hr: num(form, 'avg_hr', 30, 240, true), rpe: num(form, 'rpe', 1, 10, true),
      overall_feel: FEELS.includes(feel as any) ? feel : null, notes: String(form.get('notes') ?? '').trim().slice(0, 1000) || null,
    }), 'log');
    id = session!.id;
  } catch (e) {
    return (e as Error).message;
  }
  redirect(`/session/${id}`);
}
