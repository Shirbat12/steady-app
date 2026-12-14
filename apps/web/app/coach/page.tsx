import Link from 'next/link';
import { fmtDay, RUN_KIND_LABEL, TYPE_LABEL } from '@/lib/format';
import { athleteId, db, must } from '@/lib/server';
import { dismissSuggestion } from './actions';

export const dynamic = 'force-dynamic';

/** Instinct's feedback and suggestions. Shown apart from the plan; nothing here changes it. */
export default async function CoachNotesPage() {
  const d = await db();
  const notes = must(
    await d.from('coach_notes')
      .select('id, about_date, about_type, language, feedback, suggestion, suggestion_text, suggestion_status, source, read_at, created_at, planned_sessions(id, title)')
      .eq('athlete_id', athleteId()).order('about_date', { ascending: false }).order('created_at', { ascending: false }).limit(30),
    'notes',
  ) as any[];
  const unread = notes.filter((n) => !n.read_at).map((n) => n.id);
  if (unread.length) await d.from('coach_notes').update({ read_at: new Date().toISOString() }).in('id', unread).eq('athlete_id', athleteId());

  return (
    <main>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <span aria-hidden style={{ width: 56, height: 56, borderRadius: 28, border: '2px solid var(--coach)', background: 'var(--coach-bg)', color: 'var(--coach)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 700 }}>C</span>
        <div>
          <h1>Coach Notes</h1>
          <span className="muted" style={{ fontSize: 14 }}>Your coach&apos;s feedback, separate from your plan</span>
        </div>
      </div>

      <Link className="btn-primary" href="/coach/new">＋ Paste a reply from Instinct</Link>

      {notes.length === 0 && (
        <p className="muted">No notes yet. Ask Claude to review your week, or paste a reply from Instinct.</p>
      )}

      {notes.map((n) => {
        const s = n.suggestion;
        return (
          <article key={n.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="muted" style={{ fontSize: 13, marginTop: 8 }}>
              About {n.planned_sessions ? (
                <Link href={`/session/${n.planned_sessions.id}`} style={{ color: 'var(--text-2)' }}>{n.planned_sessions.title}</Link>
              ) : n.about_type ? TYPE_LABEL[n.about_type as keyof typeof TYPE_LABEL].toLowerCase() : 'a workout'} · {fmtDay(n.about_date)}
              {n.source === 'pasted' ? ' · from the chat' : n.source === 'coach' ? ' · from Claude' : ' · from a file'}
              {!n.read_at && <span style={{ color: 'var(--coach)' }}> · new</span>}
            </span>
            <div className="coach-card">
              <p dir="auto" lang={n.language} style={{ margin: 0, fontSize: 17, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{n.feedback}</p>
            </div>
            {n.suggestion_text && n.suggestion_status === 'proposed' && (
              <div className="card" style={{ border: '1px dashed var(--coach)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 13, color: 'var(--coach)', fontWeight: 600 }}>SUGGESTION · NOT IN YOUR PLAN</span>
                <p dir="auto" lang={n.language} style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{n.suggestion_text}</p>
                <form action={dismissSuggestion.bind(null, n.id)}>
                  <button style={{ minHeight: 44, width: '100%', borderRadius: 14, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-2)', fontSize: 15 }}>
                    Dismiss suggestion
                  </button>
                </form>
              </div>
            )}
            {s && n.suggestion_status === 'proposed' && (
              <div className="card" style={{ border: '1px dashed var(--coach)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 13, color: 'var(--coach)', fontWeight: 600 }}>SUGGESTION · NOT IN YOUR PLAN</span>
                <strong dir="auto">{s.title}</strong>
                <span className="muted" style={{ fontSize: 14 }}>
                  {fmtDay(s.date, { weekday: 'long', day: 'numeric', month: 'short' })} · {TYPE_LABEL[s.type as keyof typeof TYPE_LABEL]}
                  {s.run ? ` · ${s.run.distanceKm} km ${RUN_KIND_LABEL[s.run.kind]?.toLowerCase() ?? ''}` : ''} · {s.durationMin} min
                </span>
                {s.run?.structure && <span dir="auto" style={{ fontSize: 14 }}>{s.run.structure}</span>}
                {s.notes && <span dir="auto" lang={n.language} style={{ fontSize: 14 }}>{s.notes}</span>}
                <form action={dismissSuggestion.bind(null, n.id)}>
                  <button style={{ minHeight: 44, width: '100%', borderRadius: 14, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-2)', fontSize: 15 }}>
                    Dismiss suggestion
                  </button>
                </form>
              </div>
            )}
          </article>
        );
      })}
    </main>
  );
}
