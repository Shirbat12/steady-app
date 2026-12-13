import Link from 'next/link';
import { addDays, fmtDay, STATUS_LABEL, TYPE_LABEL } from '@/lib/format';
import { athleteId, db, must, today } from '@/lib/server';
import { PasteReply } from './PasteReply';

export const dynamic = 'force-dynamic';

/** Paste Instinct's iMessage reply and link it to the workout it is about. */
export default async function PasteReplyPage({ searchParams }: { searchParams: Promise<{ session?: string }> }) {
  const want = (await searchParams).session ?? null;
  const d = await db();
  // Workouts from the last 3 weeks that were logged or skipped (newest first), plus the one asked for.
  const rows = must(
    await d.from('planned_sessions').select('id, date, type, title, status, plans!inner(status)')
      .eq('athlete_id', athleteId()).eq('plans.status', 'published').in('status', ['done', 'partial', 'skipped'])
      .gte('date', addDays(today(), -21)).order('date', { ascending: false }).limit(40),
    'workouts',
  ) as any[];
  if (want && !rows.some((r) => r.id === want)) {
    const extra = must(await d.from('planned_sessions').select('id, date, type, title, status').eq('id', want).eq('athlete_id', athleteId()).maybeSingle(), 'workout');
    if (extra) rows.unshift(extra);
  }
  const workouts = rows.map((r) => ({
    id: r.id,
    label: `${fmtDay(r.date)} · ${TYPE_LABEL[r.type as keyof typeof TYPE_LABEL]} · ${r.title}${r.status === 'done' ? '' : ` (${STATUS_LABEL[r.status]?.toLowerCase()})`}`,
  }));

  return (
    <main>
      <Link href="/coach" className="muted" style={{ textDecoration: 'none', fontSize: 15 }}>‹ Coach Notes</Link>
      <h1>Paste Instinct&apos;s reply</h1>
      {workouts.length === 0 ? (
        <p className="muted">Log a workout first, then send its summary to Instinct.</p>
      ) : (
        <PasteReply workouts={workouts} selected={want} />
      )}
    </main>
  );
}
