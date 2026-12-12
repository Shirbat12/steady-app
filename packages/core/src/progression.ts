import type { Effort } from './types.js';

/**
 * Double progression: keep the load until every working set reaches the top of
 * the rep range at an effort that isn't "hard", then add the smallest increment.
 * Returns a reason plus a plain-language "science" line for the athlete.
 */

export interface LoggedSet {
  reps: number;
  loadKg: number;
  effort?: Effort | null;
  painFlag?: boolean;
}

export interface ProgressionInput {
  repMin: number;
  repMax: number;
  workingSets: LoggedSet[];
  /** Smallest available jump for this exercise (e.g. 2.5 kg barbell, 2 kg dumbbells). */
  incrementKg: number;
}

export interface ProgressionDecision {
  action: 'increase' | 'hold' | 'reduce' | 'swap';
  nextLoadKg: number;
  reason: string;
  science: string;
}

export function nextLoad(input: ProgressionInput): ProgressionDecision {
  const sets = input.workingSets;
  if (sets.length === 0) {
    throw new Error('nextLoad needs at least one working set');
  }
  const load = Math.max(...sets.map((s) => s.loadKg));

  if (sets.some((s) => s.painFlag)) {
    return {
      action: 'swap',
      nextLoadKg: load,
      reason: 'Pain was reported on this exercise.',
      science: 'Training through pain risks turning an irritation into an injury. Swap to a pain-free variation and let the coach review.',
    };
  }

  const allTop = sets.every((s) => s.reps >= input.repMax);
  const hardCount = sets.filter((s) => s.effort === 'hard').length;
  const belowMin = sets.filter((s) => s.reps < input.repMin).length;

  if (allTop && hardCount === 0) {
    return {
      action: 'increase',
      nextLoadKg: round(load + input.incrementKg),
      reason: `All sets hit ${input.repMax} reps without a "hard" rating.`,
      science:
        'Progressive overload: muscles adapt to the work they are given. Once a load feels manageable across all sets, a small increase keeps the stimulus high enough to drive strength gains.',
    };
  }

  if (belowMin > sets.length / 2) {
    const reduced = round(Math.max(0, load * 0.95));
    return {
      action: 'reduce',
      nextLoadKg: reduced,
      reason: `Most sets fell below ${input.repMin} reps.`,
      science:
        'Strength gains come from many good-quality reps, not grinding failed ones. A small step back (about 5%) lets you complete the target reps with good form and rebuild from there.',
    };
  }

  return {
    action: 'hold',
    nextLoadKg: load,
    reason: 'Not every set reached the top of the range yet.',
    science:
      'Double progression: you add reps at the same weight first, then weight. Staying here a little longer builds the strength to make the next jump stick.',
  };
}

const round = (n: number) => Math.round(n * 4) / 4;
