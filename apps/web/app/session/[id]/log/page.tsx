import { notFound, redirect } from 'next/navigation';
import { normalizeExerciseName } from '@steady/core';
import { loadSession } from '@/lib/data';
import { athleteId, db, must } from '@/lib/server';
import { StrengthLogger, type LoggerExercise } from './StrengthLogger';

export const dynamic = 'force-dynamic';

export default async function LogPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await loadSession(id);
  if (!s || s.type !== 'strength') notFound();
  if (!s.log || s.log.endedAt) redirect(`/session/${id}`);
  const d = await db();

  const saved = must(
    await d.from('set_logs').select('exercise_name, set_number, load_kg, reps, duration_s, effort, client_id').eq('workout_log_id', s.log.id),
    'saved sets',
  ) as any[];
  // "Last" column: the most recent earlier set of the same exercise (by name).
  const history = must(
    await d.from('set_logs').select('exercise_name, load_kg, reps, duration_s, logged_at').eq('athlete_id', athleteId())
      .neq('workout_log_id', s.log.id).eq('is_warmup', false).order('logged_at', { ascending: false }).limit(300),
    'history',
  ) as any[];
  const lastByName = new Map<string, any>();
  for (const h of history) if (h.exercise_name && !lastByName.has(normalizeExerciseName(h.exercise_name))) lastByName.set(normalizeExerciseName(h.exercise_name), h);

  const exercises: LoggerExercise[] = s.exercises.map((e) => {
    const last = lastByName.get(normalizeExerciseName(e.name));
    const mine = saved.filter((x) => x.exercise_name === e.name);
    return {
      name: e.name, exerciseId: e.exerciseId, sets: e.sets, repsMin: e.repsMin, repsMax: e.repsMax, durationS: e.durationS,
      loadKg: e.loadKg, restS: e.restS, cues: e.cues, weighted: e.weighted,
      last: last ? { loadKg: last.load_kg == null ? null : Number(last.load_kg), reps: last.reps, durationS: last.duration_s } : null,
      saved: Object.fromEntries(mine.map((x) => [x.set_number, {
        loadKg: x.load_kg == null ? null : Number(x.load_kg), reps: x.reps, durationS: x.duration_s, effort: x.effort, clientId: x.client_id,
      }])),
    };
  });

  return (
    <main>
      <StrengthLogger sessionId={s.id} workoutLogId={s.log.id} startedAt={s.log.startedAt} exercises={exercises} />
    </main>
  );
}
