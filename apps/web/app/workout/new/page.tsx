import Link from 'next/link';
import { TYPE_COLOR } from '@/lib/format';
import { db, must, today } from '@/lib/server';
import { GymChoice } from './GymChoice';
import { PickExercises } from './PickExercises';
import { QuickLog } from './QuickLog';

export const dynamic = 'force-dynamic';

const TABS = [
  { type: 'strength', label: 'Gym' },
  { type: 'run', label: 'Run' },
  { type: 'pilates', label: 'Pilates' },
  { type: 'yoga', label: 'Yoga' },
] as const;

/** Log a workout that was not in the plan: start a gym session now, or record a run or class. */
export default async function NewWorkoutPage({ searchParams }: { searchParams: Promise<{ type?: string; own?: string }> }) {
  const { type: q, own } = await searchParams;
  const pickOwn = own === '1';
  const type = TABS.find((t) => t.type === q)?.type ?? 'strength';
  const exercises = type === 'strength' && pickOwn
    ? (must(await (await db()).from('exercises').select('id, name, pattern, equipment').order('pattern').order('name'), 'exercises') as any[])
    : [];

  return (
    <main>
      <Link href="/" className="muted" style={{ textDecoration: 'none', fontSize: 15 }}>‹ Today</Link>
      <h1>Log a workout</h1>
      <nav aria-label="Workout type" style={{ display: 'flex', gap: 6 }}>
        {TABS.map((t) => (
          <Link key={t.type} href={`/workout/new?type=${t.type}`} aria-current={t.type === type ? 'page' : undefined} style={{
            flex: 1, minHeight: 44, borderRadius: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', fontWeight: 600, fontSize: 15,
            background: t.type === type ? 'var(--raised)' : 'transparent', color: t.type === type ? 'var(--text)' : 'var(--text-2)',
            border: `1px solid ${t.type === type ? TYPE_COLOR[t.type] : 'var(--border)'}`,
          }}>{t.label}</Link>
        ))}
      </nav>
      <p className="muted" style={{ margin: 0, fontSize: 15 }}>
        {type === 'strength'
          ? (pickOwn ? 'Pick exercises in the order you\'ll do them, then log sets as you go.' : 'Choose a focus. Steady picks the exercises, sets and weights, and you log as you go.')
          : 'Not in your plan? Log it here. It goes into your journal and stays even when Instinct sends a new week.'}
      </p>
      {type !== 'strength' ? <QuickLog key={type} type={type} today={today()} /> : pickOwn ? <PickExercises exercises={exercises} /> : (
        <>
          <GymChoice />
          <Link href="/workout/new?type=strength&own=1" className="muted" style={{ textAlign: 'center', minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            Or choose my own exercises
          </Link>
        </>
      )}
    </main>
  );
}
