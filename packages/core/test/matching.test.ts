import { describe, expect, it } from 'vitest';
import { matchActivitiesToWorkouts } from '../src/index.js';

describe('Garmin activity matching', () => {
  it('links overlapping sessions and ignores unrelated activities', () => {
    const workouts = [
      { id: 'w1', start: '2026-12-12T17:05:00Z', end: '2026-12-12T17:41:00Z' },
      { id: 'w2', start: '2026-12-14T06:30:00Z', end: null },
    ];
    const activities = [
      { id: 'g-walk', start: '2026-12-12T09:00:00Z', durationS: 1800 },
      { id: 'g-strength', start: '2026-12-12T17:02:00Z', durationS: 2400 },
      { id: 'g-morning', start: '2026-12-14T06:35:00Z', durationS: 2700 },
    ];
    expect(matchActivitiesToWorkouts(workouts, activities)).toEqual({ w1: 'g-strength', w2: 'g-morning' });
  });

  it('never reuses one activity for two workouts', () => {
    const workouts = [
      { id: 'a', start: '2026-12-12T17:00:00Z', end: '2026-12-12T17:30:00Z' },
      { id: 'b', start: '2026-12-12T17:10:00Z', end: '2026-12-12T17:35:00Z' },
    ];
    const activities = [{ id: 'g1', start: '2026-12-12T17:00:00Z', durationS: 1800 }];
    const m = matchActivitiesToWorkouts(workouts, activities);
    expect(Object.values(m)).toEqual(['g1']);
  });
});
