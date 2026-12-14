import Link from 'next/link';
import { SessionRow } from '@/components/SessionRow';
import { loadWeek } from '@/lib/data';
import { addDays, fmtDay } from '@/lib/format';
import { athleteId, db, mondayOf, must, today } from '@/lib/server';

export const dynamic = 'force-dynamic';

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const q = (await searchParams).week;
  const weekStart = mondayOf(q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : today());
  const { summary, sessions } = await loadWeek(weekStart);
  // Weeks Claude proposed, waiting for review (coach tools never change the plan directly).
  const proposals = must(
    await (await db()).from('plan_imports').select('id, week_start').eq('athlete_id', athleteId()).eq('proposal', true).eq('status', 'previewed').order('week_start'),
    'proposals',
  ) as { id: string; week_start: string }[];
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const runKm = Math.round(sessions.reduce((a, s) => a + (s.run?.distanceKm ?? 0), 0) * 10) / 10;
  const done = sessions.filter((s) => s.status === 'done' || s.status === 'partial').length;

  return (
    <main>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Link href={`/plan?week=${addDays(weekStart, -7)}`} aria-label="Previous week" style={navBtn}>‹</Link>
        <div style={{ textAlign: 'center' }}>
          <h1 style={{ fontSize: 22 }}>Week of {fmtDay(weekStart, { day: 'numeric', month: 'short' })}</h1>
          <span className="muted" style={{ fontSize: 14 }}>
            {sessions.length ? `${done}/${sessions.length} done${runKm ? ` · ${runKm} km running` : ''}` : 'No plan yet'}
          </span>
        </div>
        <Link href={`/plan?week=${addDays(weekStart, 7)}`} aria-label="Next week" style={navBtn}>›</Link>
      </div>

      {proposals.map((p) => (
        <Link key={p.id} href={`/plan/review/${p.id}`} className="coach-card" style={{ textDecoration: 'none', color: 'inherit', display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: 52 }}>
          <span><strong>Review Claude&apos;s plan</strong><div className="muted" style={{ fontSize: 14 }}>Week of {fmtDay(p.week_start, { day: 'numeric', month: 'short' })} · nothing changes until you confirm</div></span>
          <span aria-hidden>›</span>
        </Link>
      ))}

      {summary && <p dir="auto" className="muted" style={{ margin: 0, fontSize: 15 }}>{summary}</p>}

      {days.map((d) => {
        const list = sessions.filter((s) => s.date === d);
        return (
          <section key={d} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h2 style={{ fontSize: 14, margin: '8px 0 0', color: d === today() ? 'var(--action)' : 'var(--text-2)', fontWeight: 600 }}>
              {fmtDay(d, { weekday: 'long', day: 'numeric', month: 'short' })}
            </h2>
            {list.length ? list.map((s) => <SessionRow key={s.id} s={s} />) : <span className="muted" style={{ fontSize: 14 }}>Rest</span>}
          </section>
        );
      })}

      <Link className="btn-primary" href="/plan/import" style={{ marginTop: 12 }}>Import from Instinct</Link>
      <Link href="/workout/new" style={{ minHeight: 52, borderRadius: 14, border: '1px solid var(--border)', color: 'var(--text)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 600, textDecoration: 'none' }}>
        ＋ Log a workout
      </Link>
    </main>
  );
}

const navBtn: React.CSSProperties = {
  width: 44, height: 44, borderRadius: 22, background: 'var(--surface)', color: 'var(--text)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, textDecoration: 'none',
};
