'use client';

import { useActionState } from 'react';
import { addPastedNote } from '../actions';
import { textarea } from '../../session/[id]/ActivityLogForm';

export function PasteReply({ workouts, selected }: { workouts: { id: string; label: string }[]; selected: string | null }) {
  const [error, action, pending] = useActionState(addPastedNote, null);
  return (
    <form action={action} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <label>
        About which workout
        <select name="session" defaultValue={selected ?? workouts[0]?.id ?? ''} required>
          {workouts.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
        </select>
      </label>
      <label>
        Instinct&apos;s feedback
        <textarea name="feedback" dir="auto" rows={7} required maxLength={4000} placeholder="הדבק כאן את התשובה של Instinct" style={textarea} />
      </label>
      <label>
        Suggestion for the next workout (optional)
        <textarea name="suggestion" dir="auto" rows={3} maxLength={2000} placeholder="If Instinct suggested a next workout, paste it here" style={textarea} />
      </label>
      <p className="muted" style={{ margin: 0, fontSize: 14 }}>Saved as a Coach Note on that workout. Your plan does not change.</p>
      {error && <p role="alert" style={{ color: 'var(--caution)', margin: 0 }}>{error}</p>}
      <button className="btn-primary" disabled={pending || workouts.length === 0}>{pending ? 'Saving…' : 'Save to Coach Notes'}</button>
    </form>
  );
}
