/**
 * Match Garmin activities to logged workouts by time overlap.
 * The athlete logs sets in Steady and records a Strength activity on the watch;
 * the worker links them so the coach sees heart rate and training load per session.
 */

export interface TimeWindow {
  id: string;
  start: string; // ISO timestamp
  end?: string | null;
  durationS?: number | null;
}

const ms = (iso: string) => Date.parse(iso);

function windowOf(w: TimeWindow, fallbackMin = 45): [number, number] {
  const s = ms(w.start);
  const e = w.end ? ms(w.end) : w.durationS ? s + w.durationS * 1000 : s + fallbackMin * 60_000;
  return [s, e];
}

/**
 * Returns workoutId -> activityId. Each activity is used at most once; the pair with
 * the largest overlap wins. Pairs must overlap by at least `minOverlapMin` minutes,
 * or start within `maxStartGapMin` of each other.
 */
export function matchActivitiesToWorkouts(
  workouts: TimeWindow[],
  activities: TimeWindow[],
  opts: { minOverlapMin?: number; maxStartGapMin?: number } = {},
): Record<string, string> {
  const minOverlap = (opts.minOverlapMin ?? 10) * 60_000;
  const maxGap = (opts.maxStartGapMin ?? 20) * 60_000;
  const pairs: Array<{ w: string; a: string; score: number }> = [];

  for (const w of workouts) {
    const [ws, we] = windowOf(w);
    for (const a of activities) {
      const [as, ae] = windowOf(a);
      const overlap = Math.min(we, ae) - Math.max(ws, as);
      const gap = Math.abs(ws - as);
      if (overlap >= minOverlap || gap <= maxGap) {
        pairs.push({ w: w.id, a: a.id, score: Math.max(overlap, 0) - gap / 10 });
      }
    }
  }

  pairs.sort((x, y) => y.score - x.score);
  const out: Record<string, string> = {};
  const usedA = new Set<string>();
  for (const p of pairs) {
    if (out[p.w] || usedA.has(p.a)) continue;
    out[p.w] = p.a;
    usedA.add(p.a);
  }
  return out;
}
