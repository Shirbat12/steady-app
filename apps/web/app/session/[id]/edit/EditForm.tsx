'use client';

import { useActionState } from 'react';
import type { SessionView } from '@/lib/data';
import { editSession } from '../../actions';
import { textarea } from '../ActivityLogForm';

export function EditForm({ s }: { s: SessionView }) {
  const [error, action, pending] = useActionState(editSession.bind(null, s.id), null);
  return (
    <form action={action} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <label>Date<input type="date" name="date" defaultValue={s.date} /></label>
      <label>Title<input name="title" dir="auto" defaultValue={s.title} maxLength={80} /></label>
      <label>Duration (min)<input name="duration_min" inputMode="numeric" defaultValue={s.durationMin} /></label>
      {s.run && (
        <>
          <label>Distance (km)<input name="distance_km" inputMode="decimal" defaultValue={s.run.distanceKm} /></label>
          <label>Target<input name="target" dir="auto" defaultValue={s.run.target ?? ''} maxLength={120} /></label>
        </>
      )}
      <label>Notes<textarea name="notes" dir="auto" rows={3} defaultValue={s.notes ?? ''} maxLength={500} style={textarea} /></label>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>
        Your edit is kept if Instinct sends this week again, unless you choose Instinct&apos;s version in the import preview.
      </p>
      {error && <p role="alert" style={{ color: 'var(--caution)', margin: 0 }}>{error}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
    </form>
  );
}
