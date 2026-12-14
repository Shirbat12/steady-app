import Link from 'next/link';
import { loadWeek } from '@/lib/data';
import { addDays, fmtDay, sessionLine, TYPE_COLOR, TYPE_LABEL } from '@/lib/format';
import { athleteId, db, hourNow, mondayOf, must, today } from '@/lib/server';

export const dynamic = 'force-dynamic';

function Ring({ done, total }: { done: number; total: number }) {
  const r = 36;
  const c = 2 * Math.PI * r;
  const frac = total ? Math.min(1, done / total) : 0;
  return (
    <svg width="88" height="88" viewBox="0 0 88 88" role="img" aria-label={`${done} of ${total} sessions done`}>
      <circle cx="44" cy="44" r={r} fill="none" stroke="var(--raised)" strokeWidth="9" />
      <circle cx="44" cy="44" r={r} fill="none" stroke="var(--action)" strokeWidth="9" strokeLinecap="round"
        strokeDasharray={`${c * frac} ${c}`} transform="rotate(-90 44 44)" />
      <text x="44" y="50" textAnchor="middle" fill="var(--text)" fontSize="18" fontWeight="700">{done}/{total}</text>
    </svg>
  );
}

export default async function TodayPage() {
  const day = today();
  const weekStart = mondayOf(day);
  const { sessions } = await loadWeek(weekStart);
  const d = await db();
  const [profile, note, recentRes] = await Promise.all([
    d.from('profiles').select('display_name').eq('athlete_id', athleteId()).maybeSingle(),
    d.from('coach_notes').select('feedback, language, created_at, read_at').eq('athlete_id', athleteId())
      .order('created_at', { ascending: false }).limit(1).maybeSingle(),
    // Workouts done or skipped in the last 2 weeks, so a past one is always one tap away.
    d.from('planned_sessions').select('id, date, type, title, status, plans!inner(status), coach_notes(id)')
      .eq('athlete_id', athleteId()).eq('plans.status', 'published').in('status', ['done', 'partial', 'skipped'])
      .gte('date', addDays(day, -14)).lte('date', day).order('date', { ascending: false }).limit(6),
  ]);
  const recent = must(recentRes, 'recent') as any[];
  const latest = must(note, 'note');
  const name = profile.data?.display_name;
  const h = hourNow();
  const greeting = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';

  const isDone = (s: { status: string }) => s.status === 'done' || s.status === 'partial';
  const done = sessions.filter(isDone).length;
  const todays = sessions.filter((s) => s.date === day);
  const left = sessions.filter((s) => !isDone(s) && s.status !== 'skipped').length;

  return (
    <main>
      <div>
        <span className="muted">{fmtDay(day, { weekday: 'long', month: 'long', day: 'numeric' })}</span>
        <h1>{greeting}{name ? `, ${name}` : ''}</h1>
      </div>

      <Link href="/plan" className="card" style={{ display: 'flex', alignItems: 'center', gap: 16, textDecoration: 'none', color: 'inherit' }}>
        <Ring done={done} total={sessions.length} />
        <div>
          <strong style={{ fontSize: 18 }}>
            {sessions.length === 0 ? 'No plan this week yet' : left === 0 ? 'Week complete' : `${left} session${left > 1 ? 's' : ''} to go this week`}
          </strong>
          <div className="muted" style={{ fontSize: 15 }}>
            {sessions.length === 0 ? 'Import it from Instinct in Plan' : (['run', 'pilates', 'yoga', 'strength'] as const)
              .map((t) => [t, sessions.filter((s) => s.type === t)] as const).filter(([, l]) => l.length)
              .map(([t, l]) => `${TYPE_LABEL[t]} ${l.filter(isDone).length}/${l.length}`).join(' · ')}
          </div>
        </div>
      </Link>

      {latest && (
        <Link href="/coach" className="coach-card" style={{ textDecoration: 'none', color: 'inherit', display: 'flex', gap: 12 }}>
          <span aria-hidden style={{ flex: 'none', width: 44, height: 44, borderRadius: 22, border: '2px solid var(--coach)', color: 'var(--coach)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>I</span>
          <div style={{ minWidth: 0 }}>
            <span style={{ color: 'var(--coach)', fontSize: 14, fontWeight: 600 }}>From Instinct{latest.read_at ? '' : ' · new'}</span>
            <p dir="auto" lang={latest.language} style={{ margin: '4px 0 0', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
              {latest.feedback}
            </p>
          </div>
        </Link>
      )}

      {todays.length === 0 && sessions.length > 0 && <div className="card"><strong>Rest day</strong><div className="muted">Nothing planned today.</div></div>}

      {todays.map((s, i) => (
        <div key={s.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: TYPE_COLOR[s.type], fontSize: 14, fontWeight: 700, letterSpacing: '0.05em' }}>
              TODAY · {TYPE_LABEL[s.type].toUpperCase()}{todays.length > 1 ? ` · ${i + 1} OF ${todays.length}` : ''}
            </span>
            <span className="muted">{s.durationMin} min</span>
          </div>
          <strong dir="auto" style={{ fontSize: 24 }}>{s.title}</strong>
          <span className="muted">{sessionLine(s)}</span>
          {s.run?.target && <span dir="auto" style={{ fontSize: 15 }}>Target: {s.run.target}</span>}
          {isDone(s) || s.status === 'skipped' ? (
            <Link href={`/session/${s.id}`} style={{ color: s.status === 'skipped' ? 'var(--text-2)' : 'var(--success)', fontWeight: 600, minHeight: 44, display: 'flex', alignItems: 'center' }}>
              {s.status === 'skipped' ? 'Skipped' : '✓ Done'} · see what you did
            </Link>
          ) : (
            <Link className="btn-primary" href={`/session/${s.id}`}>{s.type === 'strength' ? '▶ Start session' : 'Open and log'}</Link>
          )}
        </div>
      ))}

      <Link href="/workout/new" style={{ minHeight: 52, borderRadius: 14, border: '1px solid var(--border)', color: 'var(--text)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 600, textDecoration: 'none' }}>
        ＋ Log a workout
      </Link>

      {recent.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
          <h2 style={{ fontSize: 18, margin: 0 }}>Recent workouts</h2>
          {recent.map((r) => (
            <Link key={r.id} href={`/session/${r.id}`} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, textDecoration: 'none', color: 'inherit', minHeight: 52 }}>
              <span style={{ minWidth: 0 }}>
                <span style={{ color: TYPE_COLOR[r.type as keyof typeof TYPE_COLOR], fontWeight: 600 }}>{TYPE_LABEL[r.type as keyof typeof TYPE_LABEL]}</span>
                <span dir="auto"> · {r.title}</span>
                <div className="muted" style={{ fontSize: 14 }}>
                  {r.date === day ? 'Today' : fmtDay(r.date, { weekday: 'short', day: 'numeric', month: 'short' })}
                  {r.status === 'skipped' ? ' · skipped' : ''}
                  {r.coach_notes?.length ? <span style={{ color: 'var(--coach)' }}> · Instinct replied</span> : ''}
                </div>
              </span>
              <span aria-hidden className="muted">›</span>
            </Link>
          ))}
        </section>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
        {Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((date) => {
          const list = sessions.filter((s) => s.date === date);
          const allDone = list.length > 0 && list.every(isDone);
          const isToday = date === day;
          return (
            <Link key={date} href={list[0] ? `/session/${list[0].id}` : '/plan'} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, textDecoration: 'none' }}>
              <span className="muted" style={{ fontSize: 13 }}>{fmtDay(date, { weekday: 'narrow' })}</span>
              <span style={{
                width: 42, height: 42, borderRadius: 21, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 600,
                background: allDone ? '#1f4d3a' : 'var(--surface)', color: allDone ? 'var(--success)' : 'var(--text-2)',
                border: isToday ? '2px solid var(--action)' : '2px solid transparent',
              }}>
                {allDone ? '✓' : list.length ? list.map((s) => TYPE_LABEL[s.type][0]).join('') : '–'}
              </span>
            </Link>
          );
        })}
      </div>
    </main>
  );
}
