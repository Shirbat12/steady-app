'use client';

import { useActionState, useState } from 'react';
import { FEEL_LABEL, RUN_KIND_LABEL } from '@/lib/format';
import { logUnplannedWorkout } from '../actions';
import { chip, textarea } from '../../session/[id]/ActivityLogForm';

/** Log a run, Pilates or yoga you did that was not in the plan. */
export function QuickLog({ type, today }: { type: 'run' | 'pilates' | 'yoga'; today: string }) {
  const [error, action, pending] = useActionState(logUnplannedWorkout, null);
  const [feel, setFeel] = useState('');
  return (
    <form action={action} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="feel" value={feel} />
      <label>Date<input type="date" name="date" defaultValue={today} max={today} /></label>
      <label>Name (optional)<input name="title" dir="auto" maxLength={80} placeholder={{ run: 'Run', pilates: 'Pilates', yoga: 'Yoga' }[type]} /></label>
      {type === 'run' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label>Distance (km)<input name="distance_km" inputMode="decimal" required /></label>
          <label>Kind
            <select name="kind" defaultValue="easy">
              {Object.entries(RUN_KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
        <label>Time (min)<input name="duration_min" inputMode="numeric" required /></label>
        <label>Avg HR<input name="avg_hr" inputMode="numeric" placeholder="optional" /></label>
        <label>Effort 1-10<input name="rpe" inputMode="numeric" placeholder="RPE" /></label>
      </div>
      <div role="radiogroup" aria-label="How it felt" style={{ display: 'flex', gap: 8 }}>
        {(Object.keys(FEEL_LABEL) as (keyof typeof FEEL_LABEL)[]).map((f) => (
          <button key={f} type="button" role="radio" aria-checked={feel === f} onClick={() => setFeel(feel === f ? '' : f)} style={chip(feel === f)}>{FEEL_LABEL[f]}</button>
        ))}
      </div>
      <label>Notes<textarea name="notes" dir="auto" rows={3} style={textarea} placeholder="How did it feel? Anything Instinct should know?" /></label>
      {error && <p role="alert" style={{ color: 'var(--caution)', margin: 0 }}>{error}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? 'Saving…' : 'Save to journal'}</button>
    </form>
  );
}
