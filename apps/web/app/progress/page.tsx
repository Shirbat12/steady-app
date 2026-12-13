import { toSessionView } from '@/lib/data';
import { addDays, fmtDay, TYPE_COLOR, TYPE_LABEL } from '@/lib/format';
import { athleteId, db, mondayOf, must, today } from '@/lib/server';

export const dynamic = 'force-dynamic';

const WEEKS = 8;

/** Plan vs done per week. Deeper charts come later (owner's build order). */
export default async function ProgressPage() {
  const thisWeek = mondayOf(today());
  const from = addDays(thisWeek, -7 * (WEEKS - 1));
  const d = await db();
  const rows = must(
    await d.from('planned_sessions')
      .select('*, plans!inner(status), planned_exercises(id), workout_logs(id, started_at, ended_at, distance_km, duration_min, avg_hr, rpe, overall_feel, notes)')
      .eq('athlete_id', athleteId()).eq('plans.status', 'published').gte('date', from).lte('date', addDays(thisWeek, 6)),
    'sessions',
  ) as any[];
  const sessions = rows.map(toSessionView);
  const weeks = Array.from({ length: WEEKS }, (_, i) => addDays(thisWeek, -7 * i));
  const isDone = (s: { status: string }) => s.status === 'done' || s.status === 'partial';

  return (
    <main>
      <h1>Progress</h1>
      <span className="muted" style={{ fontSize: 15 }}>Planned vs done, last {WEEKS} weeks</span>
      {weeks.map((w) => {
        const list = sessions.filter((s) => s.date >= w && s.date <= addDays(w, 6));
        if (!list.length) return null;
        const plannedKm = list.reduce((a, s) => a + (s.run?.distanceKm ?? 0), 0);
        const ranKm = list.reduce((a, s) => a + (s.type === 'run' ? s.log?.distanceKm ?? 0 : 0), 0);
        const done = list.filter(isDone).length;
        return (
          <div key={w} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <strong>Week of {fmtDay(w, { day: 'numeric', month: 'short' })}{w === thisWeek ? ' · this week' : ''}</strong>
              <span style={{ color: done === list.length ? 'var(--success)' : 'var(--text-2)' }}>{done}/{list.length}</span>
            </div>
            {(['run', 'pilates', 'yoga', 'strength'] as const).map((t) => {
              const ofType = list.filter((s) => s.type === t);
              if (!ofType.length) return null;
              const n = ofType.filter(isDone).length;
              return (
                <div key={t} style={{ display: 'grid', gridTemplateColumns: '72px 1fr 44px', alignItems: 'center', gap: 10, fontSize: 14 }}>
                  <span className="muted">{TYPE_LABEL[t]}</span>
                  <div style={{ height: 8, borderRadius: 4, background: 'var(--raised)' }}>
                    <div style={{ height: 8, borderRadius: 4, background: TYPE_COLOR[t], width: `${(n / ofType.length) * 100}%` }} />
                  </div>
                  <span style={{ textAlign: 'right' }}>{n}/{ofType.length}</span>
                </div>
              );
            })}
            {plannedKm > 0 && (
              <span className="muted" style={{ fontSize: 14 }}>
                Running: {Math.round(ranKm * 10) / 10} of {Math.round(plannedKm * 10) / 10} km planned
              </span>
            )}
          </div>
        );
      })}
      {sessions.length === 0 && <p className="muted">Nothing yet. Import a week and log your sessions to see them here.</p>}
    </main>
  );
}
