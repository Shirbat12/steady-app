import { describe, expect, it } from 'vitest';
import { buildGymWorkout, GYM_SLOTS, type GymLibraryItem } from '../src/index.js';

// Every exercise the templates can use, as the library would list it.
const ids = [...new Set(Object.values(GYM_SLOTS).flatMap((slots) => slots.flatMap((s) => s.options)))];
const library: GymLibraryItem[] = [
  { id: 'warmup_flow', name: 'Warm-up flow', incrementKg: 0, isTimed: true },
  ...ids.map((id) => ({ id, name: id, incrementKg: id === 'leg_press' ? 5 : 2.5, isTimed: id === 'plank' || id === 'side_plank' })),
];

describe('buildGymWorkout: pick upper or lower, get a 45-minute workout', () => {
  it('lower: warm-up then 5 exercises, 3 sets each, the first option of each slot', () => {
    const w = buildGymWorkout({ focus: 'lower', library, lastSameFocus: [], history: {} });
    expect(w.title).toBe('Lower body');
    expect(w.durationMin).toBe(45);
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['warmup_flow', 'leg_press', 'rdl_db', 'split_squat', 'leg_curl', 'dead_bug']);
    expect(w.exercises[0]).toMatchObject({ sets: 1, durationS: 300, repsMin: null });
    expect(w.exercises.slice(1).every((e) => e.sets === 3)).toBe(true);
  });

  it('upper covers push and pull, chest press first', () => {
    const w = buildGymWorkout({ focus: 'upper', library, lastSameFocus: [], history: {} });
    expect(w.title).toBe('Upper body');
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['warmup_flow', 'chest_press_machine', 'lat_pulldown', 'machine_shoulder_press', 'seated_cable_row', 'face_pull']);
  });

  it('alternates: exercises from the last workout with the same focus are swapped where there is another option', () => {
    const first = buildGymWorkout({ focus: 'lower', library, lastSameFocus: [], history: {} });
    const second = buildGymWorkout({ focus: 'lower', library, lastSameFocus: first.exercises.map((e) => e.exerciseId), history: {} });
    expect(second.exercises.map((e) => e.exerciseId)).toEqual(['warmup_flow', 'goblet_squat', 'hip_thrust', 'reverse_lunge', 'leg_extension', 'plank']);
    const third = buildGymWorkout({ focus: 'lower', library, lastSameFocus: second.exercises.map((e) => e.exerciseId), history: {} });
    expect(third.exercises).toEqual(first.exercises);
  });

  it('weights: none the first time; same weight until every set reaches the top of the range, then one step up', () => {
    const none = buildGymWorkout({ focus: 'lower', library, lastSameFocus: [], history: {} });
    expect(none.exercises[1]).toMatchObject({ exerciseId: 'leg_press', loadKg: null, repsMin: 8, repsMax: 12 });

    const notYet = buildGymWorkout({ focus: 'lower', library, lastSameFocus: [], history: { leg_press: [{ loadKg: 40, reps: 12 }, { loadKg: 40, reps: 11 }, { loadKg: 40, reps: 10 }] } });
    expect(notYet.exercises[1]!.loadKg).toBe(40);

    const up = buildGymWorkout({ focus: 'lower', library, lastSameFocus: [], history: { leg_press: [{ loadKg: 40, reps: 12 }, { loadKg: 40, reps: 12 }, { loadKg: 40, reps: 13 }] } });
    expect(up.exercises[1]!.loadKg).toBe(45);

    // The heaviest weight used counts; lighter sets are ignored.
    const mixed = buildGymWorkout({ focus: 'lower', library, lastSameFocus: [], history: { leg_press: [{ loadKg: 30, reps: 12 }, { loadKg: 40, reps: 9 }] } });
    expect(mixed.exercises[1]!.loadKg).toBe(40);
  });

  it('accessories get higher reps and shorter rest; timed core work gets seconds', () => {
    const w = buildGymWorkout({ focus: 'lower', library, lastSameFocus: [], history: {} });
    expect(w.exercises.find((e) => e.exerciseId === 'leg_curl')).toMatchObject({ repsMin: 10, repsMax: 15, restS: 60 });
    const w2 = buildGymWorkout({ focus: 'lower', library, lastSameFocus: ['dead_bug'], history: {} });
    expect(w2.exercises.find((e) => e.exerciseId === 'plank')).toMatchObject({ durationS: 30, repsMin: null, repsMax: null });
  });

  it('skips exercises that are not in the library or are excluded (for example, after a pain flag)', () => {
    const w = buildGymWorkout({ focus: 'lower', library: library.filter((e) => e.id !== 'leg_press'), lastSameFocus: [], history: {}, exclude: ['rdl_db'] });
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(['warmup_flow', 'goblet_squat', 'hip_thrust', 'split_squat', 'leg_curl', 'dead_bug']);
  });

  it('a slot with no usable option is left out rather than failing', () => {
    const w = buildGymWorkout({ focus: 'upper', library, lastSameFocus: [], history: {}, exclude: ['face_pull', 'band_pull_apart'] });
    expect(w.exercises).toHaveLength(5);
  });
});
