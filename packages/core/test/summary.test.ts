import { describe, expect, it } from 'vitest';
import { workoutSummary, type WorkoutSummaryInput } from '../src/index.js';

const run: WorkoutSummaryInput = {
  date: '2026-12-14',
  type: 'run',
  title: 'Easy run',
  addedByOwner: false,
  status: 'done',
  planned: { durationMin: 35, run: { kind: 'easy', distanceKm: 5, target: '6:20-6:50 /km' }, exercises: [] },
  done: { distanceKm: 5.1, durationMin: 34, avgHr: 142, rpe: 4, feel: 'just_right', notes: 'הרגליים הרגישו כבדות' },
  sets: [],
};

describe('workoutSummary: text to paste into the Instinct chat', () => {
  it('a run: plan, what was done (with pace) and how it felt', () => {
    expect(workoutSummary(run)).toBe(
      [
        'Steady workout log',
        'Mon 14 Dec · Run · Easy run',
        'Planned: 5 km easy · 35 min · target 6:20-6:50 /km',
        'Done: 5.1 km · 34 min · 6:40 /km · avg HR 142 · effort 4/10 · felt just right',
        'Notes: הרגליים הרגישו כבדות',
      ].join('\n'),
    );
  });

  it('strength: sets per exercise, with effort when given', () => {
    const text = workoutSummary({
      date: '2026-12-15', type: 'strength', title: 'Gym workout', addedByOwner: true, status: 'done',
      planned: { durationMin: 60, run: null, exercises: [] },
      done: { distanceKm: null, durationMin: 42, avgHr: null, rpe: 7, feel: 'too_hard', notes: null },
      sets: [
        { exercise: 'Goblet squat', loadKg: 12, reps: 10, durationS: null, effort: 'good' },
        { exercise: 'Goblet squat', loadKg: 12, reps: 9, durationS: null, effort: 'hard' },
        { exercise: 'Plank', loadKg: null, reps: null, durationS: 40, effort: null },
      ],
    });
    expect(text.split('\n')).toEqual([
      'Steady workout log',
      'Tue 15 Dec · Strength · Gym workout',
      'Not in the plan (added by me)',
      'Done: 42 min · effort 7/10 · felt too hard',
      'Goblet squat: 12 kg × 10 (good), 12 kg × 9 (hard)',
      'Plank: 40 s',
    ]);
  });

  it('skipped, and not logged yet', () => {
    expect(workoutSummary({ ...run, status: 'skipped', done: null }).split('\n').slice(-1)).toEqual(['Skipped']);
    expect(workoutSummary({ ...run, status: 'planned', done: null }).split('\n').slice(-1)).toEqual(['Not logged yet']);
  });

  it('leaves out what is unknown instead of printing empty values', () => {
    const text = workoutSummary({ ...run, done: { distanceKm: null, durationMin: 30, avgHr: null, rpe: null, feel: null, notes: null } });
    expect(text.split('\n').slice(-1)).toEqual(['Done: 30 min']);
  });
});
