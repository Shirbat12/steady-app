/**
 * Builds a beginner-friendly 45-minute gym workout from a single choice: upper or lower body.
 * Fixed, simple rules (no AI): a warm-up, then one exercise per slot. Each slot has two options
 * that alternate between workouts. Weight goes up one step only after every set of the heaviest
 * weight last time reached the top of the rep range.
 */

export type GymFocus = 'upper' | 'lower';

export interface GymSlot {
  role: 'main' | 'accessory' | 'core';
  /** Library ids in order of preference; machines first (easiest to learn). */
  options: string[];
}

export const GYM_SLOTS: Record<GymFocus, GymSlot[]> = {
  lower: [
    { role: 'main', options: ['leg_press', 'goblet_squat'] },
    { role: 'main', options: ['rdl_db', 'hip_thrust'] },
    { role: 'main', options: ['split_squat', 'reverse_lunge'] },
    { role: 'accessory', options: ['leg_curl', 'leg_extension'] },
    { role: 'core', options: ['dead_bug', 'plank', 'side_plank'] },
  ],
  upper: [
    { role: 'main', options: ['chest_press_machine', 'db_bench'] },
    { role: 'main', options: ['lat_pulldown', 'seated_cable_row'] },
    { role: 'main', options: ['machine_shoulder_press', 'db_shoulder_press'] },
    { role: 'main', options: ['seated_cable_row', 'one_arm_row'] },
    { role: 'accessory', options: ['face_pull', 'band_pull_apart'] },
  ],
};

const WARM_UP = 'warmup_flow';

export interface GymLibraryItem { id: string; name: string; incrementKg: number; isTimed: boolean }

export interface GymExercise {
  exerciseId: string;
  name: string;
  sets: number;
  repsMin: number | null;
  repsMax: number | null;
  durationS: number | null;
  loadKg: number | null;
  restS: number;
}

export interface GymWorkout { title: string; focus: GymFocus; durationMin: number; exercises: GymExercise[] }

export interface GymInput {
  focus: GymFocus;
  library: GymLibraryItem[];
  /** Exercise ids of the most recent workout with the same focus (to alternate). */
  lastSameFocus: string[];
  /** The working sets of the last time each exercise was done. */
  history: Record<string, { loadKg: number | null; reps: number | null }[]>;
  exclude?: string[];
}

const DOSE = {
  main: { sets: 3, repsMin: 8, repsMax: 12, restS: 90 },
  accessory: { sets: 3, repsMin: 10, repsMax: 15, restS: 60 },
  core: { sets: 3, repsMin: 8, repsMax: 10, restS: 45 },
} as const;

function nextLoad(item: GymLibraryItem, repsMax: number, last: GymInput['history'][string] | undefined): number | null {
  const loaded = (last ?? []).filter((s) => s.loadKg != null && s.loadKg > 0);
  if (!loaded.length) return null;
  const top = Math.max(...loaded.map((s) => s.loadKg!));
  const atTop = loaded.filter((s) => s.loadKg === top);
  const earned = atTop.every((s) => (s.reps ?? 0) >= repsMax);
  return earned && item.incrementKg > 0 ? Math.round((top + item.incrementKg) * 100) / 100 : top;
}

export function buildGymWorkout(input: GymInput): GymWorkout {
  const lib = new Map(input.library.map((e) => [e.id, e]));
  const excluded = new Set(input.exclude ?? []);
  const last = new Set(input.lastSameFocus);
  const used = new Set<string>();
  const exercises: GymExercise[] = [];

  const warm = lib.get(WARM_UP);
  if (warm) exercises.push({ exerciseId: warm.id, name: warm.name, sets: 1, repsMin: null, repsMax: null, durationS: 300, loadKg: null, restS: 0 });

  for (const slot of GYM_SLOTS[input.focus]) {
    const usable = slot.options.filter((id) => lib.has(id) && !excluded.has(id) && !used.has(id));
    if (!usable.length) continue;
    const id = usable.find((x) => !last.has(x)) ?? usable[0]!;
    const item = lib.get(id)!;
    used.add(id);
    const dose = DOSE[slot.role];
    exercises.push(
      item.isTimed
        ? { exerciseId: id, name: item.name, sets: dose.sets, repsMin: null, repsMax: null, durationS: 30, loadKg: null, restS: dose.restS }
        : { exerciseId: id, name: item.name, sets: dose.sets, repsMin: dose.repsMin, repsMax: dose.repsMax, durationS: null, loadKg: nextLoad(item, dose.repsMax, input.history[id]), restS: dose.restS },
    );
  }

  return { title: input.focus === 'upper' ? 'Upper body' : 'Lower body', focus: input.focus, durationMin: 45, exercises };
}
