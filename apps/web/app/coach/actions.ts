'use server';

import { revalidatePath } from 'next/cache';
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
