'use client';

import { useActionState, useState } from 'react';
import { startGymWorkout } from '../actions';

interface Ex { id: string; name: string; pattern: string; equipment: string[] }

const PATTERN_LABEL: Record<string, string> = {
  squat: 'Squat', hinge: 'Hinge', lunge: 'Lunge / single leg', push: 'Push', pull: 'Pull', core: 'Core', carry: 'Carry', cardio: 'Cardio',
};

export function PickExercises({ exercises }: { exercises: Ex[] }) {
  const [error, action, pending] = useActionState(startGymWorkout, null);
  // Order of picking = order in the workout.
  const [picked, setPicked] = useState<string[]>([]);
  const [custom, setCustom] = useState<string[]>(['']);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const groups = [...new Set(exercises.map((e) => e.pattern))];
  const count = picked.length + custom.filter((c) => c.trim()).length;

  return (
    <form action={action} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {picked.map((id) => <input key={id} type="hidden" name="exercise" value={id} />)}
      <label>Name (optional)<input name="title" dir="auto" placeholder="Gym workout" maxLength={80} /></label>

      {groups.map((g) => (
        <section key={g} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <h2 style={{ fontSize: 14, margin: '8px 0 0', color: 'var(--text-2)', fontWeight: 600 }}>{PATTERN_LABEL[g] ?? g}</h2>
          {exercises.filter((e) => e.pattern === g).map((e) => {
            const n = picked.indexOf(e.id);
            return (
              <button key={e.id} type="button" onClick={() => toggle(e.id)} aria-pressed={n >= 0} className="card"
                style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, border: n >= 0 ? '1px solid var(--action)' : '1px solid transparent', color: 'var(--text)', textAlign: 'left', fontSize: 16 }}>
                <span style={{
                  width: 28, height: 28, borderRadius: 14, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 14,
                  background: n >= 0 ? 'var(--action)' : 'transparent', color: 'var(--on-action)', border: n >= 0 ? 0 : '2px solid var(--border)',
                }}>{n >= 0 ? n + 1 : ''}</span>
                <span style={{ flex: 1 }}>{e.name}</span>
                <span className="muted" style={{ fontSize: 13 }}>{e.equipment.length ? e.equipment.join(', ') : 'bodyweight'}</span>
              </button>
            );
          })}
        </section>
      ))}

      <h2 style={{ fontSize: 14, margin: '8px 0 0', color: 'var(--text-2)', fontWeight: 600 }}>Something else</h2>
      {custom.map((c, i) => (
        <input key={i} name="custom" dir="auto" value={c} maxLength={80} placeholder="Exercise name, e.g. Leg press"
          onChange={(ev) => setCustom((list) => {
            const next = list.map((x, j) => (j === i ? ev.target.value : x));
            return next[next.length - 1]!.trim() ? [...next, ''] : next;
          })} />
      ))}

      {error && <p role="alert" style={{ color: 'var(--caution)', margin: 0 }}>{error}</p>}
      <div style={{ position: 'sticky', bottom: 'calc(84px + env(safe-area-inset-bottom))', paddingTop: 8, background: 'var(--bg)' }}>
        <button className="btn-primary" disabled={pending || count === 0}>
          {pending ? 'Starting…' : count ? `▶ Start with ${count} exercise${count > 1 ? 's' : ''}` : 'Pick exercises'}
        </button>
      </div>
    </form>
  );
}
