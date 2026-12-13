import type { SessionType } from '@steady/core';

export const TYPE_LABEL: Record<SessionType, string> = { run: 'Run', strength: 'Strength', pilates: 'Pilates', yoga: 'Yoga' };
/** One quiet colour per type (dots and strips); lime stays for actions, violet for Coach. */
export const TYPE_COLOR: Record<SessionType, string> = { run: '#5cc8ff', strength: '#ff8a5c', pilates: '#f2c94c', yoga: '#3ddc97' };

export const RUN_KIND_LABEL: Record<string, string> = {
  easy: 'Easy', recovery: 'Recovery', long: 'Long', tempo: 'Tempo', intervals: 'Intervals', race: 'Race',
};

export const FEEL_LABEL = { too_easy: 'Too easy', just_right: 'Just right', too_hard: 'Too hard' } as const;

export function fmtDay(date: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}

export function addDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "5 km · easy · 35 min" style one-liner for a session. */
export function sessionLine(s: {
  type: SessionType;
  durationMin: number;
  run: { kind: string; distanceKm: number } | null;
  exercises: unknown[];
  intensity: string | null;
}) {
  const parts: string[] = [];
  if (s.run) parts.push(`${s.run.distanceKm} km`, RUN_KIND_LABEL[s.run.kind]?.toLowerCase() ?? s.run.kind);
  if (s.type === 'strength') parts.push(`${s.exercises.length} exercises`);
  if (s.intensity && !s.run) parts.push(s.intensity);
  parts.push(`${s.durationMin} min`);
  return parts.join(' · ');
}

export const STATUS_LABEL: Record<string, string> = { planned: 'Planned', done: 'Done', partial: 'Partly done', skipped: 'Skipped', moved: 'Moved' };
