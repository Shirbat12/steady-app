import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  parseImportFile,
  previewNotes,
  previewWeek,
  resolveWeekImport,
  type CurrentSession,
  type ImportSession,
  type PreviewContext,
} from '../src/index.js';

const example = (name: string) => JSON.parse(readFileSync(new URL(`../../../docs/examples/${name}`, import.meta.url), 'utf8'));
const weekFile = () => example('week.json');
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

function parsedWeek(raw = weekFile()) {
  const r = parseImportFile(raw);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.file.week!;
}

/** Sessions as Steady would hold them after importing `sessions`. */
function asCurrent(sessions: ImportSession[], patch: Record<string, Partial<CurrentSession>> = {}): CurrentSession[] {
  return sessions.map((s, i) => {
    const { id, ...rest } = s;
    return { ...rest, dbId: `db-${i}`, externalId: id, status: 'planned', hasLog: false, editedInSteady: false, ...patch[id] };
  });
}

const ctx = (over: Partial<PreviewContext> = {}): PreviewContext => ({
  today: '2026-12-13',
  current: [],
  fileHash: 'hash-new',
  generatedAt: '2026-12-13T18:30:00+02:00',
  lastApplied: null,
  history: { previousWeekRunKm: 27, longestRecentRunKm: 12, previousWeekMinutes: 400, heaviestLoadKg: {} },
  ...over,
});

const errorPaths = (raw: unknown) => {
  const r = parseImportFile(raw);
  return r.ok ? [] : r.errors.map((e) => `${e.path}: ${e.message}`);
};

describe('parseImportFile: the agreed format', () => {
  it('accepts the example week (8 sessions, all four types)', () => {
    const r = parseImportFile(weekFile());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.warnings).toEqual([]);
    expect(r.file.week!.sessions).toHaveLength(8);
    expect(new Set(r.file.week!.sessions.map((s) => s.type))).toEqual(new Set(['run', 'strength', 'pilates', 'yoga']));
    const wed = r.file.week!.sessions.find((s) => s.id === 'w51-wed-run')!;
    expect(wed.run).toMatchObject({ kind: 'intervals', distanceKm: 6 });
    const plank = r.file.week!.sessions.find((s) => s.type === 'strength')!.exercises.find((e) => e.name === 'Plank')!;
    expect(plank).toMatchObject({ durationS: 40, repsMin: null });
  });

  it('accepts the example Coach Notes with Hebrew feedback and a suggestion', () => {
    const r = parseImportFile(JSON.stringify(example('notes.json')));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const n = r.file.notes[0]!;
    expect(n.language).toBe('he');
    expect(n.feedback).toContain('ריצה קלה');
    expect(n.suggestion?.run?.distanceKm).toBe(5.5);
    expect(r.file.week).toBeNull();
  });

  it('refuses numbers written as text and unknown fields (wrong units)', () => {
    const raw = weekFile();
    raw.week.sessions[1].run.distance_km = '5k';
    raw.week.sessions[5].run.distance_miles = 3;
    raw.week.sessions[0].durration_min = 50;
    const errs = errorPaths(raw);
    expect(errs.some((e) => e.startsWith('week.sessions[1].run.distance_km'))).toBe(true);
    expect(errs.some((e) => e.startsWith('week.sessions[5].run.distance_miles') && /unknown field/.test(e))).toBe(true);
    expect(errs.some((e) => e.startsWith('week.sessions[0].durration_min'))).toBe(true);
  });

  it('refuses bad dates: not a Monday, outside the week, not a real date', () => {
    const a = weekFile();
    a.week.start = '2026-12-15';
    expect(errorPaths(a).some((e) => e.startsWith('week.start') && /Monday/.test(e))).toBe(true);
    const b = weekFile();
    b.week.sessions[7].date = '2026-12-21';
    expect(errorPaths(b).some((e) => e.startsWith('week.sessions[7].date') && /inside the week/.test(e))).toBe(true);
    const c = weekFile();
    c.week.sessions[0].date = '2026-02-30';
    expect(errorPaths(c).some((e) => e.startsWith('week.sessions[0].date'))).toBe(true);
    const d = weekFile();
    d.generated_at = '2026-12-13 18:30';
    expect(errorPaths(d).some((e) => e.startsWith('generated_at'))).toBe(true);
  });

  it('refuses duplicates: the same id twice, or the same date + type + title twice', () => {
    const a = weekFile();
    a.week.sessions[5].id = 'w51-mon-run';
    expect(errorPaths(a).some((e) => /duplicate id/.test(e))).toBe(true);
    const b = weekFile();
    b.week.sessions.push({ ...clone(b.week.sessions[0]), id: 'other-id' });
    expect(errorPaths(b).some((e) => /same date, type and title/.test(e))).toBe(true);
  });

  it('checks each type has the right details', () => {
    const raw = weekFile();
    delete raw.week.sessions[1].run;
    raw.week.sessions[2].exercises = [];
    raw.week.sessions[0].run = { kind: 'easy', distance_km: 5 };
    delete raw.week.sessions[2].exercises;
    const errs = errorPaths(raw);
    expect(errs.some((e) => e.startsWith('week.sessions[1].run'))).toBe(true);
    expect(errs.some((e) => e.startsWith('week.sessions[2].exercises'))).toBe(true);
    expect(errs.some((e) => e.startsWith('week.sessions[0].run') && /only runs/.test(e))).toBe(true);

    const noReps = weekFile();
    delete noReps.week.sessions[2].exercises[0].reps_min;
    delete noReps.week.sessions[2].exercises[0].reps_max;
    expect(errorPaths(noReps).some((e) => e.startsWith('week.sessions[2].exercises[0]'))).toBe(true);
  });

  it('warns (does not refuse) when a run pace suggests a units mix-up', () => {
    const raw = weekFile();
    raw.week.sessions[5].duration_min = 10; // 5 km in 10 min = 2:00 /km
    const r = parseImportFile(raw);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.warnings.map((w) => w.path)).toEqual(['week.sessions[5]']);
  });

  it('refuses a wrong format, an empty file, invalid JSON, and a suggestion dated before its workout', () => {
    expect(errorPaths({ ...weekFile(), format: 'steady.v2' }).some((e) => e.startsWith('format'))).toBe(true);
    expect(errorPaths({ format: 'steady.v1', source: 'Instinct', generated_at: '2026-12-13T18:30:00+02:00' }).length).toBeGreaterThan(0);
    expect(errorPaths('{"format": ').some((e) => /not valid JSON/.test(e))).toBe(true);
    const n = example('notes.json');
    n.notes[0].suggestion.date = '2026-12-14';
    expect(errorPaths(n).some((e) => e.startsWith('notes[0].suggestion.date'))).toBe(true);
  });
});

describe('previewWeek: what is new or changing', () => {
  it('first import: every session is new and applied by default', () => {
    const p = previewWeek(parsedWeek(), ctx());
    expect(p.counts).toMatchObject({ added: 8, changed: 0, removed: 0, unchanged: 0 });
    expect(p.items.every((i) => i.applyByDefault)).toBe(true);
    expect(p.flags).toEqual([]);
  });

  it('the same file again: nothing changes, and it says so', () => {
    const week = parsedWeek();
    const p = previewWeek(week, ctx({ current: asCurrent(week.sessions), fileHash: 'h1', lastApplied: { fileHash: 'h1', generatedAt: '2026-12-13T18:30:00+02:00' } }));
    expect(p.counts).toMatchObject({ added: 0, changed: 0, removed: 0, unchanged: 8 });
    expect(p.notices.map((n) => n.code)).toContain('SAME_FILE');
  });

  it('shows field-level changes and removed sessions', () => {
    const week = parsedWeek();
    const current = asCurrent(week.sessions);
    const raw = weekFile();
    raw.week.sessions[3].run.distance_km = 6.5;
    raw.week.sessions.pop(); // yoga removed
    const p = previewWeek(parsedWeek(raw), ctx({ current }));
    expect(p.counts).toMatchObject({ changed: 1, removed: 1, unchanged: 6 });
    const changed = p.items.find((i) => i.kind === 'changed')!;
    expect(changed.changes).toEqual([{ field: 'run.distance_km', from: 6, to: 6.5 }]);
    expect(p.items.find((i) => i.kind === 'removed')!.current!.externalId).toBe('w51-sun-yoga');
  });

  it('never changes or removes a session that is already done, even if asked', () => {
    const week = parsedWeek();
    const current = asCurrent(week.sessions, { 'w51-mon-run': { status: 'done' }, 'w51-sun-yoga': { hasLog: true } });
    const raw = weekFile();
    raw.week.sessions[1].run.distance_km = 7;
    raw.week.sessions.pop();
    const p = previewWeek(parsedWeek(raw), ctx({ current }));
    const mon = p.items.find((i) => i.key === 'w51-mon-run')!;
    expect(mon).toMatchObject({ kind: 'changed', protection: 'logged', overridable: false, applyByDefault: false });
    const r = resolveWeekImport(p, new Set(['w51-mon-run', 'w51-sun-yoga']));
    expect(r.update).toEqual([]);
    expect(r.remove).toEqual([]);
    expect(r.kept.sort()).toEqual(['w51-mon-run', 'w51-sun-yoga']);
  });

  it('keeps a hand edit unless the owner picks Instinct\'s version', () => {
    const week = parsedWeek();
    const current = asCurrent(week.sessions, { 'w51-fri-run': { editedInSteady: true, durationMin: 30 } });
    const p = previewWeek(week, ctx({ current }));
    const fri = p.items.find((i) => i.key === 'w51-fri-run')!;
    expect(fri).toMatchObject({ kind: 'changed', protection: 'manual_edit', overridable: true, applyByDefault: false });
    expect(resolveWeekImport(p).update).toEqual([]);
    expect(resolveWeekImport(p, new Set(['w51-fri-run'])).update.map((u) => u.dbId)).toEqual(['db-5']);
  });

  it('treats sessions dated in the past as protected but overridable', () => {
    const week = parsedWeek();
    const raw = weekFile();
    raw.week.sessions[1].run.distance_km = 6;
    const p = previewWeek(parsedWeek(raw), ctx({ current: asCurrent(week.sessions), today: '2026-12-16' }));
    expect(p.items.find((i) => i.key === 'w51-mon-run')).toMatchObject({ protection: 'past', overridable: true, applyByDefault: false });
  });

  it('matches a session without an Instinct id by date and type (shown as changed, not removed + added)', () => {
    const week = parsedWeek();
    const current = asCurrent(week.sessions, { 'w51-sat-run': { externalId: null, title: 'Long one' } });
    const p = previewWeek(week, ctx({ current }));
    expect(p.counts).toMatchObject({ added: 0, removed: 0, changed: 1 });
    expect(p.items.find((i) => i.key === 'w51-sat-run')!.changes).toEqual([{ field: 'title', from: 'Long one', to: 'Long run' }]);
  });

  it('a workout the owner added in Steady is never matched to, replaced or removed by an import', () => {
    const week = parsedWeek();
    const gym: CurrentSession = {
      date: '2026-12-15', type: 'strength', title: 'Gym workout', durationMin: 45, startTime: null, intensity: null, notes: null, run: null,
      exercises: [], dbId: 'db-gym', externalId: null, status: 'planned', hasLog: false, editedInSteady: false, manual: true,
    };
    const p = previewWeek(week, ctx({ current: [gym] }));
    // Instinct's Tuesday strength is added, not matched to the owner's own workout on the same day.
    expect(p.items.find((i) => i.key === 'w51-tue-strength')!.kind).toBe('added');
    const own = p.items.find((i) => i.key === 'db:db-gym')!;
    expect(own).toMatchObject({ kind: 'removed', protection: 'manual_edit', applyByDefault: false });
    expect(resolveWeekImport(p).remove).toEqual([]);
  });

  it('warns when the file is older than the one already applied', () => {
    const p = previewWeek(parsedWeek(), ctx({ lastApplied: { fileHash: 'other', generatedAt: '2026-12-13T20:00:00+02:00' } }));
    expect(p.notices.map((n) => n.code)).toContain('OLDER_FILE');
  });
});

describe('previewWeek: big jumps are flagged for review, never blocked', () => {
  const codes = (p: ReturnType<typeof previewWeek>) => p.flags.map((f) => f.code).sort();

  it('the owner\'s usual week raises no flags', () => {
    expect(previewWeek(parsedWeek(), ctx()).flags).toEqual([]);
  });

  it('flags running distance, long run, hard runs, loads and total time', () => {
    const raw = weekFile();
    raw.week.sessions[6].run.distance_km = 16; // long run 12 -> 16, week 28 -> 32
    raw.week.sessions[5].run.kind = 'tempo'; // Fri tempo + Wed intervals: fine; Sat long is easy
    raw.week.sessions[3].date = '2026-12-17'; // intervals Thu, tempo Fri: back to back
    raw.week.sessions[2].exercises[0].load_kg = 20; // goblet squat 12 -> 20
    const p = previewWeek(parsedWeek(raw), ctx({
      history: { previousWeekRunKm: 27, longestRecentRunKm: 12, previousWeekMinutes: 250, heaviestLoadKg: { 'goblet squat': 12 } },
    }));
    expect(codes(p)).toEqual(['HARD_RUNS_BACK_TO_BACK', 'LOAD_JUMP', 'LONG_RUN_JUMP', 'RUN_VOLUME_JUMP', 'TIME_JUMP']);
    expect(resolveWeekImport(p).insert).toHaveLength(8); // flags do not stop the import
  });

  it('uses the owner\'s limits', () => {
    const raw = weekFile();
    raw.week.sessions[6].run.distance_km = 16;
    const p = previewWeek(parsedWeek(raw), ctx({ limits: { maxLongRunIncreaseKm: 5, maxWeeklyRunKmIncreasePct: 0.25 } }));
    expect(p.flags).toEqual([]);
  });

  it('skips flags when there is no history yet', () => {
    const raw = weekFile();
    raw.week.sessions[6].run.distance_km = 20;
    const p = previewWeek(parsedWeek(raw), ctx({ history: { previousWeekRunKm: null, longestRecentRunKm: null, previousWeekMinutes: null, heaviestLoadKg: {} } }));
    expect(p.flags).toEqual([]);
  });
});

describe('previewNotes', () => {
  it('skips notes already imported, so the same file twice adds nothing', () => {
    const r = parseImportFile(example('notes.json'));
    if (!r.ok) throw new Error('example must parse');
    expect(previewNotes(r.file.notes, []).new).toHaveLength(1);
    const again = previewNotes(r.file.notes, ['note-w51-mon-run']);
    expect(again.new).toHaveLength(0);
    expect(again.alreadyImported).toHaveLength(1);
  });
});
