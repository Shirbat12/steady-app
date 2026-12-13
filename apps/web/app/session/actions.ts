'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { loadSession } from '@/lib/data';
import { addDays } from '@/lib/format';
import { athleteId, db, mondayOf, must } from '@/lib/server';

const FEELS = ['too_easy', 'just_right', 'too_hard'] as const;
const EFFORTS = ['easy', 'good', 'hard'] as const;

/** A number from a form field within [min, max], or null when empty. Throws on nonsense. */
function numField(form: FormData, name: string, min: number, max: number, int = false): number | null {
  const raw = String(form.get(name) ?? '').trim().replace(',', '.');
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) {
    throw new Error(`${name} must be ${int ? 'a whole number ' : ''}between ${min} and ${max}`);
  }
  return n;
}

async function ownSession(id: string) {
  const s = await loadSession(id);
  if (!s) throw new Error('Session not found');
  return s;
}

/** Strength: open (or reuse) the workout log, then go to the logger. */
export async function startWorkout(sessionId: string) {
  const s = await ownSession(sessionId);
  if (!s.log) {
    const d = await db();
    must(
      await d.from('workout_logs').insert({ athlete_id: athleteId(), planned_session_id: s.id, started_at: new Date().toISOString(), type: s.type, source: 'app' }),
      'start workout',
    );
  }
  redirect(`/session/${sessionId}/log`);
}

export interface SetInput {
  workoutLogId: string;
  exerciseId: string | null;
  exerciseName: string;
  setNumber: number;
  loadKg: number | null;
  reps: number | null;
  durationS: number | null;
  effort: (typeof EFFORTS)[number] | null;
  /** Made on the device per set: saving the same set again updates it instead of adding one. */
  clientId: string;
}

export async function saveSet(input: SetInput): Promise<{ ok: true } | { ok: false; message: string }> {
  const d = await db();
  const log = must(await d.from('workout_logs').select('id').eq('id', input.workoutLogId).eq('athlete_id', athleteId()).maybeSingle(), 'log');
  if (!log) return { ok: false, message: 'Workout not found' };
  const bad =
    (input.loadKg !== null && (input.loadKg < 0 || input.loadKg > 400)) ||
    (input.reps !== null && (!Number.isInteger(input.reps) || input.reps < 0 || input.reps > 100)) ||
    (input.durationS !== null && (input.durationS < 0 || input.durationS > 3600)) ||
    (input.effort !== null && !EFFORTS.includes(input.effort)) ||
    !/^[A-Za-z0-9-]{8,64}$/.test(input.clientId);
  if (bad) return { ok: false, message: 'That set has a value out of range.' };
  const r = await d.from('set_logs').upsert(
    {
      workout_log_id: input.workoutLogId,
      athlete_id: athleteId(),
      exercise_id: input.exerciseId,
      exercise_name: input.exerciseName,
      set_number: input.setNumber,
      load_kg: input.loadKg,
      reps: input.reps,
      duration_s: input.durationS,
      effort: input.effort,
      client_id: input.clientId,
    },
    { onConflict: 'athlete_id,client_id' },
  );
  return r.error ? { ok: false, message: r.error.message } : { ok: true };
}

/** Strength: close the workout with how it felt; partly done when fewer sets than planned. */
export async function finishWorkout(sessionId: string, form: FormData) {
  const s = await ownSession(sessionId);
  if (!s.log) throw new Error('No workout started');
  const d = await db();
  const feel = String(form.get('feel') ?? '');
  const planned = s.exercises.reduce((a, e) => a + e.sets, 0);
  const { count } = await d.from('set_logs').select('id', { count: 'exact', head: true }).eq('workout_log_id', s.log.id);
  must(
    await d.from('workout_logs').update({
      ended_at: new Date().toISOString(),
      overall_feel: FEELS.includes(feel as any) ? feel : null,
      rpe: numField(form, 'rpe', 1, 10, true),
      notes: String(form.get('notes') ?? '').trim().slice(0, 1000) || null,
      duration_min: Math.max(1, Math.round((Date.now() - Date.parse(s.log.startedAt)) / 60000)),
    }).eq('id', s.log.id).eq('athlete_id', athleteId()),
    'finish',
  );
  must(
    await d.from('planned_sessions').update({ status: s.source === 'manual' || (count ?? 0) >= planned ? 'done' : 'partial' }).eq('id', s.id).eq('athlete_id', athleteId()),
    'status',
  );
  revalidatePath('/', 'layout');
  redirect(`/session/${sessionId}`);
}

/** Runs, Pilates, yoga: what was actually done and how it felt (one log per session). */
export async function logActivity(sessionId: string, _prev: string | null, form: FormData): Promise<string | null> {
  try {
    const s = await ownSession(sessionId);
    const d = await db();
    const status = String(form.get('status'));
    if (!['done', 'partial', 'skipped'].includes(status)) return 'Choose done, partly done or skipped.';
    const feel = String(form.get('feel') ?? '');
    const fields = {
      type: s.type,
      distance_km: s.type === 'run' ? numField(form, 'distance_km', 0.1, 100) : null,
      duration_min: numField(form, 'duration_min', 1, 600, true),
      avg_hr: numField(form, 'avg_hr', 30, 240, true),
      rpe: numField(form, 'rpe', 1, 10, true),
      overall_feel: FEELS.includes(feel as any) ? feel : null,
      notes: String(form.get('notes') ?? '').trim().slice(0, 1000) || null,
    };
    if (status !== 'skipped') {
      if (s.log) {
        must(await d.from('workout_logs').update(fields).eq('id', s.log.id).eq('athlete_id', athleteId()), 'update log');
      } else {
        must(
          await d.from('workout_logs').insert({
            ...fields,
            athlete_id: athleteId(),
            planned_session_id: s.id,
            started_at: new Date(`${s.date}T12:00:00Z`).toISOString(),
            ended_at: new Date(`${s.date}T12:00:00Z`).toISOString(),
            source: 'app',
          }),
          'save log',
        );
      }
    }
    must(await d.from('planned_sessions').update({ status }).eq('id', s.id).eq('athlete_id', athleteId()), 'status');
  } catch (e) {
    return (e as Error).message;
  }
  revalidatePath('/', 'layout');
  redirect(`/session/${sessionId}`);
}

/** Quick edit by hand. Marks the session as edited, so a later import keeps this version unless chosen. */
export async function editSession(sessionId: string, _prev: string | null, form: FormData): Promise<string | null> {
  try {
    const s = await ownSession(sessionId);
    const weekStart = mondayOf(s.date);
    const date = String(form.get('date') ?? s.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < weekStart || date > addDays(weekStart, 6)) {
      return `Keep the date inside the same week (${weekStart} to ${addDays(weekStart, 6)}).`;
    }
    const title = String(form.get('title') ?? '').trim();
    if (!title || title.length > 80) return 'Title: 1 to 80 characters.';
    const patch: Record<string, unknown> = {
      date,
      title,
      duration_min: numField(form, 'duration_min', 5, 300, true) ?? s.durationMin,
      notes: String(form.get('notes') ?? '').trim().slice(0, 500) || null,
      edited_at: new Date().toISOString(),
    };
    if (s.type === 'run') {
      patch.distance_km = numField(form, 'distance_km', 0.5, 60) ?? s.run?.distanceKm;
      patch.target_effort = String(form.get('target') ?? '').trim().slice(0, 120) || null;
    }
    const d = await db();
    must(await d.from('planned_sessions').update(patch).eq('id', s.id).eq('athlete_id', athleteId()), 'edit');
  } catch (e) {
    return (e as Error).message;
  }
  revalidatePath('/', 'layout');
  redirect(`/session/${sessionId}`);
}
