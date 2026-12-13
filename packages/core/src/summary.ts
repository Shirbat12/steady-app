import type { SessionType } from './guardrails/plan.js';

/**
 * Plain-text summary of one workout, for the owner to paste into their chat with Instinct.
 * Facts only (plan, what was done, how it felt); unknown values are left out.
 */

export interface WorkoutSummaryInput {
  date: string;
  type: SessionType;
  title: string;
  /** Logged without being in Instinct's plan. */
  addedByOwner: boolean;
  status: 'planned' | 'done' | 'partial' | 'skipped' | 'moved';
  planned: {
    durationMin: number;
    run: { kind: string; distanceKm: number; target: string | null } | null;
    exercises: { name: string; sets: number }[];
  };
  done: {
    distanceKm: number | null;
    durationMin: number | null;
    avgHr: number | null;
    rpe: number | null;
    feel: 'too_easy' | 'just_right' | 'too_hard' | null;
    notes: string | null;
  } | null;
  sets: { exercise: string; loadKg: number | null; reps: number | null; durationS: number | null; effort: string | null }[];
}

const TYPE: Record<SessionType, string> = { run: 'Run', strength: 'Strength', pilates: 'Pilates', yoga: 'Yoga' };
const FEEL = { too_easy: 'too easy', just_right: 'just right', too_hard: 'too hard' } as const;

function day(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  const wd = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(d);
  const dm = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d);
  return `${wd} ${dm}`;
}

function pace(km: number, min: number) {
  const p = min / km;
  let m = Math.floor(p);
  let s = Math.round((p - m) * 60);
  if (s === 60) { m++; s = 0; }
  return `${m}:${String(s).padStart(2, '0')} /km`;
}

export function workoutSummary(w: WorkoutSummaryInput): string {
  const lines = ['Steady workout log', `${day(w.date)} · ${TYPE[w.type]} · ${w.title}`];

  if (w.addedByOwner) lines.push('Not in the plan (added by me)');
  else {
    const p: string[] = [];
    if (w.planned.run) p.push(`${w.planned.run.distanceKm} km ${w.planned.run.kind}`);
    if (w.planned.exercises.length) p.push(`${w.planned.exercises.length} exercises`);
    p.push(`${w.planned.durationMin} min`);
    if (w.planned.run?.target) p.push(`target ${w.planned.run.target}`);
    lines.push(`Planned: ${p.join(' · ')}`);
  }

  if (w.status === 'skipped') {
    lines.push('Skipped');
  } else if (!w.done) {
    lines.push('Not logged yet');
  } else {
    const d = w.done;
    const parts: string[] = [];
    if (d.distanceKm != null) parts.push(`${d.distanceKm} km`);
    if (d.durationMin != null) parts.push(`${d.durationMin} min`);
    if (d.distanceKm && d.durationMin) parts.push(pace(d.distanceKm, d.durationMin));
    if (d.avgHr != null) parts.push(`avg HR ${d.avgHr}`);
    if (d.rpe != null) parts.push(`effort ${d.rpe}/10`);
    if (d.feel) parts.push(`felt ${FEEL[d.feel]}`);
    lines.push(`${w.status === 'partial' ? 'Partly done' : 'Done'}: ${parts.join(' · ') || 'yes'}`);

    // Sets grouped per exercise, in the order they were done.
    const order: string[] = [];
    const byEx = new Map<string, string[]>();
    for (const s of w.sets) {
      if (!byEx.has(s.exercise)) { byEx.set(s.exercise, []); order.push(s.exercise); }
      const amount = s.reps != null ? (s.loadKg != null ? `${s.loadKg} kg × ${s.reps}` : `${s.reps} reps`) : s.durationS != null ? `${s.durationS} s` : '';
      byEx.get(s.exercise)!.push(`${amount}${s.effort ? ` (${s.effort})` : ''}`);
    }
    for (const ex of order) lines.push(`${ex}: ${byEx.get(ex)!.join(', ')}`);
    if (d.notes) lines.push(`Notes: ${d.notes}`);
  }
  return lines.join('\n');
}
