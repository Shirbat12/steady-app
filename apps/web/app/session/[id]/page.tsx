import Link from 'next/link';
import { notFound } from 'next/navigation';
import { loadSession } from '@/lib/data';
import { FEEL_LABEL, fmtDay, RUN_KIND_LABEL, STATUS_LABEL, TYPE_COLOR, TYPE_LABEL } from '@/lib/format';
import { athleteId, db, must, mondayOf } from '@/lib/server';
import { startWorkout } from '../actions';
import { ActivityLogForm } from './ActivityLogForm';
import { SummaryActions } from '@/components/SummaryActions';
import { summaryFor } from '@/lib/summary';

export const dynamic = 'force-dynamic';

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await loadSession(id);
  if (!s) notFound();
  const d = await db();
  const notes = must(
    await d.from('coach_notes').select('id, feedback, language, created_at, suggestion_text, suggestion_status').eq('athlete_id', athleteId()).eq('planned_session_id', s.id).order('created_at'),
    'notes',
  ) as any[];
  const sets = s.log
    ? (must(await d.from('set_logs').select('exercise_name, set_number, load_kg, reps, duration_s, effort').eq('workout_log_id', s.log.id).order('logged_at'), 'sets') as any[])
    : [];

  return (
    <main>
      <Link href={`/plan?week=${mondayOf(s.date)}`} className="muted" style={{ textDecoration: 'none', fontSize: 15 }}>‹ Plan</Link>
      <span style={{ fontSize: 13, fontWeight: 600, letterSpacing: '0.04em', color: TYPE_COLOR[s.type] }}>
        {TYPE_LABEL[s.type].toUpperCase()} · {fmtDay(s.date, { weekday: 'long', day: 'numeric', month: 'short' })}
      </span>
      <h1 dir="auto">{s.title}</h1>
      <span className="muted">
        {s.source === 'manual' ? (s.log?.durationMin ? `${s.log.durationMin} min` : 'Added by you') : `${s.durationMin} min`}{s.startTime ? ` · ${s.startTime}` : ''}{s.intensity ? ` · ${s.intensity}` : ''} · {STATUS_LABEL[s.status]}
        {s.editedAt ? ' · edited by you' : ''}
      </span>

      {s.run && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <strong>{s.run.distanceKm} km · {RUN_KIND_LABEL[s.run.kind] ?? s.run.kind}</strong>
          {s.run.target && <span dir="auto">Target: {s.run.target}</span>}
          {s.run.structure && <span dir="auto" className="muted">{s.run.structure}</span>}
        </div>
      )}
      {s.notes && <p dir="auto" className="card" style={{ margin: 0 }}>{s.notes}</p>}

      {s.type === 'strength' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {s.exercises.map((e) => (
            <div key={e.plannedId} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span dir="auto">{e.name}</span>
              <span className="muted" style={{ whiteSpace: 'nowrap' }}>
                {e.sets} × {e.durationS ? `${e.durationS} s` : e.repsMin === e.repsMax ? e.repsMin : `${e.repsMin}-${e.repsMax}`}
                {e.loadKg != null ? ` · ${e.loadKg} kg` : ''}
              </span>
            </div>
          ))}
        </div>
      )}

      {s.log && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6, border: '1px solid #234d3c' }}>
          <strong style={{ color: 'var(--success)' }}>What you did</strong>
          <span>
            {[s.log.distanceKm != null && `${s.log.distanceKm} km`, s.log.durationMin != null && `${s.log.durationMin} min`,
              s.log.avgHr != null && `${s.log.avgHr} bpm`, s.log.rpe != null && `effort ${s.log.rpe}/10`, s.log.feel && FEEL_LABEL[s.log.feel]]
              .filter(Boolean).join(' · ') || (s.log.endedAt ? 'Logged' : 'In progress')}
          </span>
          {sets.length > 0 && (
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>
              {sets.map((x, n) => (
                <li key={n} dir="auto">{x.exercise_name} · set {x.set_number}: {x.load_kg != null ? `${Number(x.load_kg)} kg × ` : ''}{x.reps ?? `${x.duration_s} s`}{x.effort ? ` (${x.effort})` : ''}</li>
              ))}
            </ul>
          )}
          {s.log.notes && <span dir="auto" className="muted">{s.log.notes}</span>}
        </div>
      )}

      {notes.map((n) => (
        <Link key={n.id} href="/coach" className="coach-card" style={{ textDecoration: 'none', color: 'inherit' }}>
          <span style={{ fontSize: 13, color: 'var(--coach)' }}>From Instinct</span>
          <p dir="auto" lang={n.language} style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{n.feedback}</p>
          {n.suggestion_text && n.suggestion_status === 'proposed' && (
            <p dir="auto" lang={n.language} className="muted" style={{ margin: '8px 0 0', fontSize: 14, whiteSpace: 'pre-wrap' }}>Suggestion (not in your plan): {n.suggestion_text}</p>
          )}
        </Link>
      ))}

      {(s.log?.endedAt || s.status === 'skipped' || (s.log && s.type !== 'strength')) && <SummaryActions text={await summaryFor(s)} sessionId={s.id} />}

      {s.type === 'strength' ? (
        s.status === 'planned' || (s.log && !s.log.endedAt) ? (
          <form action={startWorkout.bind(null, s.id)}>
            <button className="btn-primary">{s.log ? 'Continue session' : '▶ Start session'}</button>
          </form>
        ) : null
      ) : s.log || s.status === 'skipped' ? (
        <details className="card">
          <summary style={{ minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer', fontWeight: 600 }}>Change what you logged</summary>
          <ActivityLogForm sessionId={s.id} isRun={s.type === 'run'} log={s.log} plannedMin={s.durationMin} plannedKm={s.run?.distanceKm ?? null} />
        </details>
      ) : (
        <ActivityLogForm sessionId={s.id} isRun={s.type === 'run'} log={s.log} plannedMin={s.durationMin} plannedKm={s.run?.distanceKm ?? null} />
      )}

      <Link href={`/session/${s.id}/edit`} style={{ textAlign: 'center', color: 'var(--text-2)', minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        Edit this session
      </Link>
    </main>
  );
}
