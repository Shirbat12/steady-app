import { workoutSummary } from '@steady/core';
import type { SessionView } from './data';
import { db, must } from './server';

/** The text the owner copies into their Instinct chat for one workout. */
export async function summaryFor(s: SessionView): Promise<string> {
  const sets = s.log
    ? (must(
        await (await db()).from('set_logs').select('exercise_name, load_kg, reps, duration_s, effort, logged_at')
          .eq('workout_log_id', s.log.id).eq('is_warmup', false).order('logged_at'),
        'sets',
      ) as any[])
    : [];
  return workoutSummary({
    date: s.date,
    type: s.type,
    title: s.title,
    addedByOwner: s.source === 'manual',
    status: s.status,
    planned: {
      durationMin: s.durationMin,
      run: s.run ? { kind: s.run.kind, distanceKm: s.run.distanceKm, target: s.run.target } : null,
      exercises: s.exercises.map((e) => ({ name: e.name, sets: e.sets })),
    },
    done: s.log
      ? { distanceKm: s.log.distanceKm, durationMin: s.log.durationMin, avgHr: s.log.avgHr, rpe: s.log.rpe, feel: s.log.feel, notes: s.log.notes }
      : null,
    sets: sets.map((x) => ({
      exercise: x.exercise_name ?? 'Exercise',
      loadKg: x.load_kg == null ? null : Number(x.load_kg),
      reps: x.reps,
      durationS: x.duration_s,
      effort: x.effort,
    })),
  });
}
