'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { athleteId, db, must } from '@/lib/server';

/** Hide a suggestion. Notes never change the plan, so this only changes the note. */
export async function dismissSuggestion(noteId: string) {
  const d = await db();
  must(
    await d.from('coach_notes').update({ suggestion_status: 'dismissed' }).eq('id', noteId).eq('athlete_id', athleteId()).eq('suggestion_status', 'proposed'),
    'dismiss',
  );
  revalidatePath('/coach');
}

const HEBREW = /[֐-׿]/;

/**
 * Save Instinct's reply from the iMessage chat as a Coach Note on one workout. Never changes the
 * plan: a suggestion stays a suggestion.
 */
export async function addPastedNote(_prev: string | null, form: FormData): Promise<string | null> {
  const d = await db();
  const sessionId = String(form.get('session') ?? '');
  const feedback = String(form.get('feedback') ?? '').trim();
  const suggestion = String(form.get('suggestion') ?? '').trim();
  if (!feedback) return 'Paste Instinct\'s feedback.';
  if (feedback.length > 4000) return 'Feedback: up to 4000 characters.';
  if (suggestion.length > 2000) return 'Suggestion: up to 2000 characters.';

  const s = must(
    await d.from('planned_sessions').select('id, date, type, workout_logs(id, started_at)').eq('id', sessionId).eq('athlete_id', athleteId()).maybeSingle(),
    'workout',
  ) as any;
  if (!s) return 'Choose the workout this reply is about.';
  const dup = must(
    await d.from('coach_notes').select('id').eq('athlete_id', athleteId()).eq('planned_session_id', s.id).eq('feedback', feedback).limit(1),
    'duplicate check',
  ) as any[];
  if (dup.length) return 'This reply is already saved on that workout.';

  const log = [...(s.workout_logs ?? [])].sort((a: any, b: any) => b.started_at.localeCompare(a.started_at))[0];
  must(
    await d.from('coach_notes').insert({
      athlete_id: athleteId(),
      external_id: `pasted-${crypto.randomUUID()}`,
      source: 'pasted',
      about_date: s.date,
      about_type: s.type,
      planned_session_id: s.id,
      workout_log_id: log?.id ?? null,
      language: HEBREW.test(feedback) ? 'he' : 'en',
      feedback,
      suggestion_text: suggestion || null,
      suggestion_status: suggestion ? 'proposed' : null,
    }),
    'save note',
  );
  revalidatePath('/', 'layout');
  redirect('/coach');
}
