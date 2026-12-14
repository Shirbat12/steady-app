'use client';

import { useEffect, useMemo, useState } from 'react';
import { finishWorkout, saveSet } from '../../actions';
import { chip, textarea } from '../ActivityLogForm';
import { FEEL_LABEL } from '@/lib/format';

export interface LoggerExercise {
  name: string;
  exerciseId: string | null;
  sets: number;
  repsMin: number | null;
  repsMax: number | null;
  durationS: number | null;
  loadKg: number | null;
  restS: number | null;
  cues: string[];
  weighted: boolean;
  last: { loadKg: number | null; reps: number | null; durationS: number | null } | null;
  /** Sets already saved in this workout, by set number. */
  saved: Record<number, { loadKg: number | null; reps: number | null; durationS: number | null; effort: Effort | null; clientId: string }>;
}

type Effort = 'easy' | 'good' | 'hard';
interface Row { kg: string; amount: string; done: boolean; effort: Effort | null; clientId: string }

const newId = () => crypto.randomUUID();
const toNum = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));

export function StrengthLogger({ sessionId, workoutLogId, startedAt, exercises }: {
  sessionId: string; workoutLogId: string; startedAt: string; exercises: LoggerExercise[];
}) {
  const [rows, setRows] = useState<Row[][]>(() =>
    exercises.map((e) =>
      Array.from({ length: e.sets }, (_, i) => {
        const s = e.saved[i + 1];
        const target = e.durationS ?? e.repsMax ?? e.last?.reps ?? null;
        return s
          ? { kg: s.loadKg?.toString() ?? '', amount: (s.reps ?? s.durationS ?? '').toString(), done: true, effort: s.effort, clientId: s.clientId }
          : { kg: (e.loadKg ?? e.last?.loadKg ?? '').toString(), amount: target?.toString() ?? '', done: false, effort: null, clientId: newId() };
      }),
    ),
  );
  const [ex, setEx] = useState(() => Math.max(0, rows.findIndex((r) => r.some((x) => !x.done))));
  const [rest, setRest] = useState<{ until: number; setIdx: number } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [feel, setFeel] = useState('');

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const e = exercises[ex]!;
  const exRows = rows[ex]!;
  const active = exRows.findIndex((r) => !r.done);
  const timed = e.durationS != null;
  const elapsed = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
  const restLeft = rest ? Math.ceil((rest.until - now) / 1000) : 0;
  const allDone = useMemo(() => rows.every((r) => r.every((x) => x.done)), [rows]);
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  function update(setIdx: number, patch: Partial<Row>) {
    setRows((rs) => rs.map((r, i) => (i !== ex ? r : r.map((x, j) => (j === setIdx ? { ...x, ...patch } : x)))));
  }

  async function persist(setIdx: number, row: Row) {
    const amount = toNum(row.amount);
    const res = await saveSet({
      workoutLogId,
      exerciseId: e.exerciseId,
      exerciseName: e.name,
      setNumber: setIdx + 1,
      loadKg: toNum(row.kg),
      reps: timed ? null : amount,
      durationS: timed ? amount : null,
      effort: row.effort,
      clientId: row.clientId,
    });
    setError(res.ok ? null : res.message);
    return res.ok;
  }

  async function doneSet() {
    if (active < 0) return;
    const row = { ...exRows[active]!, done: true };
    if (await persist(active, row)) {
      update(active, { done: true });
      setRest({ until: Date.now() + (e.restS ?? 90) * 1000, setIdx: active });
    }
  }

  async function rate(effort: Effort) {
    if (!rest) return;
    const row = { ...exRows[rest.setIdx]!, effort };
    update(rest.setIdx, { effort });
    await persist(rest.setIdx, row);
  }

  if (finishing) {
    return (
      <form action={finishWorkout.bind(null, sessionId)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h1>How was it?</h1>
        <div role="radiogroup" aria-label="How it felt" style={{ display: 'flex', gap: 8 }}>
          {(Object.keys(FEEL_LABEL) as (keyof typeof FEEL_LABEL)[]).map((f) => (
            <button key={f} type="button" role="radio" aria-checked={feel === f} onClick={() => setFeel(f)} style={chip(feel === f)}>{FEEL_LABEL[f]}</button>
          ))}
        </div>
        <input type="hidden" name="feel" value={feel} />
        <label>Effort 1-10<input name="rpe" inputMode="numeric" placeholder="RPE" /></label>
        <label>Notes<textarea name="notes" dir="auto" rows={3} style={textarea} placeholder="Anything Instinct should know?" /></label>
        <button className="btn-primary">Save workout</button>
        <button type="button" onClick={() => setFinishing(false)} style={{ ...chip(false), flex: 'none' }}>Back to logging</button>
      </form>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button onClick={() => setFinishing(true)} style={pill}>End</button>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 20, fontWeight: 700 }}>{mmss(elapsed)}</div>
          <div className="muted" style={{ fontSize: 14 }}>Exercise {ex + 1} of {exercises.length}</div>
        </div>
        <span style={{ width: 64 }} />
      </div>
      <div style={{ height: 6, background: 'var(--raised)', borderRadius: 3 }}>
        <div style={{ height: 6, borderRadius: 3, background: 'var(--action)', width: `${((ex + (active < 0 ? 1 : active / exRows.length)) / exercises.length) * 100}%` }} />
      </div>

      <h1 dir="auto">{e.name}</h1>
      {e.cues.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {e.cues.map((c) => <span key={c} className="card" style={{ padding: '6px 12px', fontSize: 14 }}>{c}</span>)}
        </div>
      )}
      {!timed && e.weighted && e.loadKg == null && !e.last && (
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>
          First time: start light. Pick a weight you can lift about {e.repsMax ?? 12} times with good form, then note it; next time Steady suggests the weight.
        </p>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '32px 1fr 1fr 1fr 48px', gap: 8, alignItems: 'center', fontSize: 13 }} className="muted">
        <span>SET</span><span>LAST</span><span>KG</span><span>{timed ? 'SEC' : 'REPS'}</span><span />
      </div>
      {exRows.map((r, i) => (
        <div key={i} style={{
          display: 'grid', gridTemplateColumns: '32px 1fr 1fr 1fr 48px', gap: 8, alignItems: 'center', padding: '10px 12px', borderRadius: 16,
          background: r.done ? '#13261f' : i === active ? 'var(--raised)' : 'var(--surface)', border: i === active ? '1px solid var(--border)' : '1px solid transparent',
        }}>
          <strong style={{ color: i === active ? 'var(--action)' : undefined }}>{i + 1}</strong>
          <span className="muted">
            {e.last ? `${e.last.loadKg ?? '–'} × ${e.last.reps ?? e.last.durationS ?? '–'}` : '–'}
          </span>
          <input aria-label={`Set ${i + 1} kg`} inputMode="decimal" value={r.kg} disabled={r.done && i !== rest?.setIdx}
            onChange={(ev) => update(i, { kg: ev.target.value })} style={cell} />
          <input aria-label={`Set ${i + 1} ${timed ? 'seconds' : 'reps'}`} inputMode="numeric" value={r.amount} disabled={r.done && i !== rest?.setIdx}
            onChange={(ev) => update(i, { amount: ev.target.value })} style={cell} />
          <span aria-label={r.done ? 'done' : 'not done'} style={{
            width: 40, height: 40, borderRadius: 20, display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: r.done ? 'var(--success)' : 'transparent', border: r.done ? 0 : '2px solid var(--border)', color: 'var(--on-action)', fontWeight: 700,
          }}>{r.done ? '✓' : ''}</span>
        </div>
      ))}

      <button onClick={() => setRows((rs) => rs.map((r, i) => (i !== ex ? r : [...r, {
          kg: r[r.length - 1]?.kg ?? '', amount: r[r.length - 1]?.amount ?? '', done: false, effort: null, clientId: newId(),
        }])))} disabled={exRows.length >= 10} style={{ ...chip(false), flex: 'none' }}>+ Add set</button>

      {rest && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div>
              <div className="muted" style={{ fontSize: 14 }}>Rest after set {rest.setIdx + 1}</div>
              <div style={{ fontSize: 40, fontWeight: 700 }}>{restLeft > 0 ? mmss(restLeft) : 'Go'}</div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button style={pill} onClick={() => setRest({ ...rest, until: rest.until - 15000 })}>−15</button>
              <button style={pill} onClick={() => setRest({ ...rest, until: rest.until + 15000 })}>+15</button>
              <button style={pill} onClick={() => setRest(null)}>Skip</button>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="muted" style={{ fontSize: 14, minWidth: 64 }}>Set {rest.setIdx + 1} felt</span>
            {(['easy', 'good', 'hard'] as const).map((f) => (
              <button key={f} onClick={() => rate(f)} style={chip(exRows[rest.setIdx]?.effort === f)}>{f[0]!.toUpperCase() + f.slice(1)}</button>
            ))}
          </div>
        </div>
      )}

      {error && <p role="alert" style={{ color: 'var(--caution)', margin: 0 }}>Not saved: {error}</p>}

      {active >= 0 ? (
        <button className="btn-primary" onClick={doneSet}>Done set {active + 1}</button>
      ) : ex < exercises.length - 1 ? (
        <button className="btn-primary" onClick={() => { setEx(ex + 1); setRest(null); }}>Next exercise</button>
      ) : (
        <button className="btn-primary" onClick={() => setFinishing(true)}>{allDone ? 'Finish' : 'Finish early'}</button>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <button disabled={ex === 0} onClick={() => { setEx(ex - 1); setRest(null); }} style={{ ...chip(false), opacity: ex === 0 ? 0.4 : 1 }}>‹ Previous</button>
        <button disabled={ex === exercises.length - 1} onClick={() => { setEx(ex + 1); setRest(null); }} style={{ ...chip(false), opacity: ex === exercises.length - 1 ? 0.4 : 1 }}>Skip to next ›</button>
      </div>
    </div>
  );
}

const pill: React.CSSProperties = { minHeight: 44, minWidth: 56, padding: '0 14px', borderRadius: 22, border: 0, background: 'var(--raised)', color: 'var(--text)', fontSize: 16, fontWeight: 600 };
const cell: React.CSSProperties = { width: '100%', textAlign: 'center', fontSize: 20, fontWeight: 700, padding: 0 };
