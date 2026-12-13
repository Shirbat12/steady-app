'use client';

import { useActionState, useState } from 'react';
import type { WorkoutLogView } from '@/lib/data';
import { FEEL_LABEL } from '@/lib/format';
import { logActivity } from '../actions';

/** Run, Pilates or yoga: what was actually done and how it felt. */
export function ActivityLogForm({ sessionId, isRun, log, plannedMin, plannedKm }: {
  sessionId: string; isRun: boolean; log: WorkoutLogView | null; plannedMin: number; plannedKm: number | null;
}) {
  const [error, action, pending] = useActionState(logActivity.bind(null, sessionId), null);
  const [status, setStatus] = useState<'done' | 'partial' | 'skipped'>('done');
  const [feel, setFeel] = useState<string>(log?.feel ?? '');

  return (
    <form action={action} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <strong>{log ? 'Update what you did' : 'Log it'}</strong>
      <div role="radiogroup" aria-label="How did it go" style={{ display: 'flex', gap: 8 }}>
        {(['done', 'partial', 'skipped'] as const).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={status === s} onClick={() => setStatus(s)} style={chip(status === s)}>
            {s === 'done' ? 'Done' : s === 'partial' ? 'Partly' : 'Skipped'}
          </button>
        ))}
      </div>
      <input type="hidden" name="status" value={status} />
      {status !== 'skipped' && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: isRun ? '1fr 1fr' : '1fr', gap: 10 }}>
            {isRun && (
              <label>Distance (km)<input name="distance_km" inputMode="decimal" defaultValue={log?.distanceKm ?? plannedKm ?? ''} /></label>
            )}
            <label>Time (min)<input name="duration_min" inputMode="numeric" defaultValue={log?.durationMin ?? plannedMin} /></label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label>Avg heart rate<input name="avg_hr" inputMode="numeric" defaultValue={log?.avgHr ?? ''} placeholder="optional" /></label>
            <label>Effort 1-10<input name="rpe" inputMode="numeric" defaultValue={log?.rpe ?? ''} placeholder="RPE" /></label>
          </div>
          <div role="radiogroup" aria-label="How it felt" style={{ display: 'flex', gap: 8 }}>
            {(Object.keys(FEEL_LABEL) as (keyof typeof FEEL_LABEL)[]).map((f) => (
              <button key={f} type="button" role="radio" aria-checked={feel === f} onClick={() => setFeel(feel === f ? '' : f)} style={chip(feel === f)}>
                {FEEL_LABEL[f]}
              </button>
            ))}
          </div>
          <input type="hidden" name="feel" value={feel} />
        </>
      )}
      <label>
        Notes
        <textarea name="notes" dir="auto" rows={3} defaultValue={log?.notes ?? ''} placeholder="How did it feel? Anything Instinct should know?" style={textarea} />
      </label>
      {error && <p role="alert" style={{ color: 'var(--caution)', margin: 0 }}>{error}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
    </form>
  );
}

export const chip = (on: boolean): React.CSSProperties => ({
  flex: 1, minHeight: 44, borderRadius: 22, fontSize: 15, fontWeight: 600,
  border: on ? '0' : '1px solid var(--border)', background: on ? 'var(--action)' : 'transparent', color: on ? 'var(--on-action)' : 'var(--text)',
});

export const textarea: React.CSSProperties = {
  borderRadius: 12, border: '1px solid var(--border)', background: 'var(--raised)', color: 'var(--text)', padding: 12, fontSize: 16, fontFamily: 'inherit',
};
