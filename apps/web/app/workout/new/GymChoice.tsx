'use client';

import { useActionState } from 'react';
import { startGymWorkout } from '../actions';

const CHOICES = [
  { focus: 'upper', label: 'Upper body', detail: 'Chest, back, shoulders' },
  { focus: 'lower', label: 'Lower body', detail: 'Legs, glutes, core' },
] as const;

/** One tap: Steady builds a ~45-minute workout (warm-up + 5 exercises) and starts it. */
export function GymChoice() {
  const [error, action, pending] = useActionState(startGymWorkout, null);
  return (
    <form action={action} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {CHOICES.map((c) => (
        <button key={c.focus} name="focus" value={c.focus} disabled={pending} className="card"
          style={{ minHeight: 88, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', gap: 4, border: '1px solid #ff8a5c', color: 'var(--text)', fontSize: 20, fontWeight: 700, textAlign: 'left', cursor: 'pointer' }}>
          {c.label}
          <span className="muted" style={{ fontSize: 15, fontWeight: 400 }}>{c.detail} · about 45 min</span>
        </button>
      ))}
      {pending && <p className="muted" style={{ margin: 0 }}>Building your workout…</p>}
      {error && <p role="alert" style={{ color: 'var(--caution)', margin: 0 }}>{error}</p>}
    </form>
  );
}
