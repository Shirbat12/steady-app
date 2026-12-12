import Link from 'next/link';

/**
 * Today (home). See "2 · Today" in the design canvas.
 * TODO(claude-code, phase 3): load the published plan, weekly goal ring (sessions done / days_per_week),
 * latest coach message, today's session card with "Why this changed", and the week strip
 * (rest days shown as planned, never as missed).
 */
export default function TodayPage() {
  return (
    <main>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>Today</p>
      <h1>Good morning</h1>
      <section className="card" aria-label="Weekly goal">
        <strong>0 of 3 sessions this week</strong>
        <p className="muted" style={{ margin: '4px 0 0' }}>Weekly goal ring goes here.</p>
      </section>
      <section className="coach-card" aria-label="From your coach">
        <span style={{ color: 'var(--coach)', fontSize: 13, fontWeight: 600 }}>From Coach</span>
        <p style={{ margin: '4px 0 0' }}>Latest coach message goes here.</p>
      </section>
      <section className="card" aria-label="Today's session">
        <h2 style={{ margin: '0 0 8px', fontSize: 24 }}>Today&apos;s session</h2>
        <p className="muted" style={{ margin: '0 0 12px' }}>Title, duration, equipment, why chip.</p>
        <Link className="btn-primary" href="/session/today">Start session</Link>
      </section>
    </main>
  );
}
