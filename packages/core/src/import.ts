import {
  DEFAULT_PLAN_LIMITS,
  HARD_RUN_TYPES,
  maxAllowedLoadIncrease,
  maxAllowedLongRunKm,
  SESSION_TYPES,
  type Intensity,
  type PlanLimits,
  type RunType,
  type SessionType,
} from './guardrails/plan.js';

/**
 * Import of plans and Coach Notes written by the owner's coach app (Instinct), format
 * `steady.v1` (spec: docs/IMPORT_FORMAT.md). Pure functions: parse and check a file, compare
 * it with what Steady holds, and decide what an import would change. Nothing here writes.
 */

export const IMPORT_FORMAT = 'steady.v1';

// ---------- Parsed shapes ----------

export interface ImportExercise {
  name: string;
  sets: number;
  repsMin: number | null;
  repsMax: number | null;
  durationS: number | null;
  loadKg: number | null;
  restS: number | null;
  notes: string | null;
}

export interface ImportRun {
  kind: RunType;
  distanceKm: number;
  target: string | null;
  structure: string | null;
}

export interface ImportSession {
  /** Instinct's stable id. */
  id: string;
  date: string;
  type: SessionType;
  title: string;
  durationMin: number;
  startTime: string | null;
  intensity: Intensity | null;
  notes: string | null;
  run: ImportRun | null;
  exercises: ImportExercise[];
}

export interface ImportWeek {
  start: string;
  summary: string | null;
  sessions: ImportSession[];
}

export interface ImportNote {
  id: string;
  about: { date: string; sessionId: string | null; type: SessionType | null };
  language: string;
  feedback: string;
  suggestion: ImportSession | null;
}

export interface ImportFile {
  format: typeof IMPORT_FORMAT;
  source: string;
  generatedAt: string;
  week: ImportWeek | null;
  notes: ImportNote[];
}

export interface FileProblem {
  /** Where in the file, e.g. week.sessions[2].run.distance_km. */
  path: string;
  message: string;
  code?: string;
}

export type ParseResult =
  | { ok: true; file: ImportFile; warnings: FileProblem[] }
  | { ok: false; errors: FileProblem[] };

// ---------- Small helpers ----------

const RUN_KINDS: RunType[] = ['easy', 'recovery', 'long', 'tempo', 'intervals', 'race'];
const INTENSITIES: Intensity[] = ['easy', 'moderate', 'hard'];
const ID_RE = /^[A-Za-z0-9._:-]{1,80}$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
/** Run paces outside this window (min per km) usually mean a units mix-up. */
const PACE_MIN = 3;
const PACE_MAX = 12;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function isRealDate(s: string): boolean {
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  return d.getUTCFullYear() === +m[1]! && d.getUTCMonth() === +m[2]! - 1 && d.getUTCDate() === +m[3]!;
}

export function addIsoDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Lowercase, trimmed, single spaces: used to match exercise names across files and logs. */
export const normalizeExerciseName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

/** Reads fields from one JSON object, collecting problems instead of throwing. */
class Fields {
  constructor(
    private readonly o: Record<string, unknown>,
    private readonly path: string,
    private readonly errors: FileProblem[],
  ) {}

  static of(v: unknown, path: string, allowed: string[], errors: FileProblem[]): Fields | null {
    if (!isObj(v)) {
      errors.push({ path, message: 'must be an object' });
      return null;
    }
    for (const k of Object.keys(v)) {
      if (!allowed.includes(k)) errors.push({ path: `${path}.${k}`, message: `unknown field (allowed: ${allowed.join(', ')})` });
    }
    return new Fields(v, path, errors);
  }

  at(key: string) {
    return this.path ? `${this.path}.${key}` : key;
  }

  has(key: string) {
    return this.o[key] !== undefined && this.o[key] !== null;
  }

  raw(key: string) {
    return this.o[key];
  }

  private fail(key: string, message: string): null {
    this.errors.push({ path: this.at(key), message });
    return null;
  }

  text(key: string, opts: { required?: boolean; max: number; pattern?: RegExp; patternHint?: string }): string | null {
    const v = this.o[key];
    if (v === undefined || v === null) return opts.required ? this.fail(key, 'is required') : null;
    if (typeof v !== 'string') return this.fail(key, 'must be text');
    const t = v.trim();
    if (opts.required && t.length === 0) return this.fail(key, 'must not be empty');
    if (t.length > opts.max) return this.fail(key, `is too long (max ${opts.max} characters)`);
    if (opts.pattern && !opts.pattern.test(t)) return this.fail(key, opts.patternHint ?? 'has the wrong format');
    return t.length ? t : null;
  }

  num(key: string, opts: { required?: boolean; min: number; max: number; int?: boolean; unit: string }): number | null {
    const v = this.o[key];
    if (v === undefined || v === null) return opts.required ? this.fail(key, 'is required') : null;
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      return this.fail(key, `must be a plain number in ${opts.unit}${typeof v === 'string' ? `, not text ("${v}")` : ''}`);
    }
    if (opts.int && !Number.isInteger(v)) return this.fail(key, `must be a whole number of ${opts.unit}`);
    if (v < opts.min || v > opts.max) return this.fail(key, `must be between ${opts.min} and ${opts.max} ${opts.unit}`);
    return v;
  }

  oneOf<T extends string>(key: string, values: readonly T[], required: boolean): T | null {
    const v = this.o[key];
    if (v === undefined || v === null) return required ? this.fail(key, 'is required') : null;
    if (typeof v !== 'string' || !values.includes(v as T)) return this.fail(key, `must be one of: ${values.join(', ')}`);
    return v as T;
  }

  date(key: string, required: boolean): string | null {
    const v = this.text(key, { required, max: 10 });
    if (v === null) return null;
    return isRealDate(v) ? v : this.fail(key, 'must be a real date, YYYY-MM-DD');
  }
}

// ---------- Parsing ----------

function parseExercise(raw: unknown, path: string, errors: FileProblem[]): ImportExercise | null {
  const f = Fields.of(raw, path, ['name', 'sets', 'reps_min', 'reps_max', 'duration_s', 'load_kg', 'rest_s', 'notes'], errors);
  if (!f) return null;
  const before = errors.length;
  const ex: ImportExercise = {
    name: f.text('name', { required: true, max: 80 }) ?? '',
    sets: f.num('sets', { required: true, min: 1, max: 10, int: true, unit: 'sets' }) ?? 0,
    repsMin: f.num('reps_min', { min: 1, max: 50, int: true, unit: 'reps' }),
    repsMax: f.num('reps_max', { min: 1, max: 50, int: true, unit: 'reps' }),
    durationS: f.num('duration_s', { min: 5, max: 600, int: true, unit: 'seconds' }),
    loadKg: f.num('load_kg', { min: 0, max: 300, unit: 'kg' }),
    restS: f.num('rest_s', { min: 0, max: 600, int: true, unit: 'seconds' }),
    notes: f.text('notes', { max: 200 }),
  };
  const hasReps = f.has('reps_min') || f.has('reps_max');
  if (hasReps && f.has('duration_s')) errors.push({ path, message: 'use either reps (reps_min, reps_max) or duration_s, not both' });
  else if (!hasReps && !f.has('duration_s')) errors.push({ path, message: 'needs reps_min and reps_max, or duration_s for a timed exercise' });
  else if (hasReps && (!f.has('reps_min') || !f.has('reps_max'))) errors.push({ path, message: 'needs both reps_min and reps_max (equal for a fixed number)' });
  else if (ex.repsMin !== null && ex.repsMax !== null && ex.repsMin > ex.repsMax) errors.push({ path, message: 'reps_min must not be more than reps_max' });
  return errors.length === before ? ex : null;
}

function parseSession(raw: unknown, path: string, errors: FileProblem[], warnings: FileProblem[]): ImportSession | null {
  const f = Fields.of(raw, path, ['id', 'date', 'type', 'title', 'duration_min', 'start_time', 'intensity', 'notes', 'run', 'exercises'], errors);
  if (!f) return null;
  const before = errors.length;
  const type = f.oneOf('type', SESSION_TYPES, true);
  const s: ImportSession = {
    id: f.text('id', { required: true, max: 80, pattern: ID_RE, patternHint: 'may only use letters, digits and . _ : -' }) ?? '',
    date: f.date('date', true) ?? '',
    type: type ?? 'strength',
    title: f.text('title', { required: true, max: 80 }) ?? '',
    durationMin: f.num('duration_min', { required: true, min: 5, max: 300, int: true, unit: 'minutes' }) ?? 0,
    startTime: f.text('start_time', { max: 5, pattern: TIME_RE, patternHint: 'must be HH:MM (24 h)' }),
    intensity: f.oneOf('intensity', INTENSITIES, false),
    notes: f.text('notes', { max: 500 }),
    run: null,
    exercises: [],
  };

  if (type === 'run') {
    if (!f.has('run')) errors.push({ path: f.at('run'), message: 'is required for a run (kind and distance_km)' });
    else {
      const r = Fields.of(f.raw('run'), f.at('run'), ['kind', 'distance_km', 'target', 'structure'], errors);
      if (r) {
        const kind = r.oneOf('kind', RUN_KINDS, true);
        const distanceKm = r.num('distance_km', { required: true, min: 0.5, max: 60, unit: 'km' });
        if (kind && distanceKm !== null) {
          s.run = { kind, distanceKm, target: r.text('target', { max: 120 }), structure: r.text('structure', { max: 300 }) };
        }
      }
    }
  } else if (type && f.has('run')) {
    errors.push({ path: f.at('run'), message: `only runs have run details (this is ${type})` });
  }

  if (type === 'strength') {
    const list = f.raw('exercises');
    if (!Array.isArray(list) || list.length === 0 || list.length > 15) {
      errors.push({ path: f.at('exercises'), message: 'a strength session needs a list of 1 to 15 exercises' });
    } else {
      s.exercises = list
        .map((e, i) => parseExercise(e, `${f.at('exercises')}[${i}]`, errors))
        .filter((e): e is ImportExercise => e !== null);
      const seen = new Set<string>();
      list.forEach((_, i) => {
        const n = s.exercises[i] && normalizeExerciseName(s.exercises[i]!.name);
        if (n && seen.has(n)) warnings.push({ path: `${f.at('exercises')}[${i}]`, code: 'REPEATED_EXERCISE', message: `${s.exercises[i]!.name} appears twice in this session` });
        if (n) seen.add(n);
      });
    }
  } else if (type && f.has('exercises')) {
    errors.push({ path: f.at('exercises'), message: `only strength sessions have exercises (this is ${type})` });
  }

  if (errors.length > before) return null;
  if (s.run) {
    const pace = s.durationMin / s.run.distanceKm;
    if (pace < PACE_MIN || pace > PACE_MAX) {
      const p = `${Math.floor(pace)}:${String(Math.round((pace % 1) * 60)).padStart(2, '0')}`;
      warnings.push({
        path,
        code: 'CHECK_UNITS',
        message: `${s.title}: ${s.run.distanceKm} km in ${s.durationMin} min is ${p} /km. Check distance (km, not miles) and duration (minutes).`,
      });
    }
  }
  return s;
}

function parseWeek(raw: unknown, errors: FileProblem[], warnings: FileProblem[]): ImportWeek | null {
  const f = Fields.of(raw, 'week', ['start', 'summary', 'sessions'], errors);
  if (!f) return null;
  const before = errors.length;
  const start = f.date('start', true);
  if (start && new Date(`${start}T00:00:00Z`).getUTCDay() !== 1) errors.push({ path: f.at('start'), message: 'must be a Monday' });
  const summary = f.text('summary', { max: 300 });
  const list = f.raw('sessions');
  if (!Array.isArray(list) || list.length > 21) {
    errors.push({ path: f.at('sessions'), message: 'must be a list of 0 to 21 sessions' });
    return null;
  }
  const sessions: ImportSession[] = [];
  const ids = new Map<string, number>();
  const keys = new Map<string, number>();
  list.forEach((rawS, i) => {
    const path = `week.sessions[${i}]`;
    const s = parseSession(rawS, path, errors, warnings);
    if (!s) return;
    if (start && (s.date < start || s.date > addIsoDays(start, 6))) {
      errors.push({ path: `${path}.date`, message: `must be inside the week (${start} to ${addIsoDays(start, 6)})` });
    }
    const dupId = ids.get(s.id);
    if (dupId !== undefined) errors.push({ path: `${path}.id`, message: `duplicate id "${s.id}" (also sessions[${dupId}])` });
    ids.set(s.id, i);
    const key = `${s.date}|${s.type}|${s.title.toLowerCase()}`;
    const dupKey = keys.get(key);
    if (dupKey !== undefined) errors.push({ path, message: `same date, type and title as sessions[${dupKey}]: looks duplicated` });
    keys.set(key, i);
    sessions.push(s);
  });
  return errors.length > before || !start ? null : { start, summary, sessions };
}

function parseNotes(raw: unknown, errors: FileProblem[], warnings: FileProblem[]): ImportNote[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20) {
    errors.push({ path: 'notes', message: 'must be a list of 1 to 20 notes' });
    return [];
  }
  const out: ImportNote[] = [];
  const ids = new Set<string>();
  raw.forEach((rawN, i) => {
    const path = `notes[${i}]`;
    const f = Fields.of(rawN, path, ['id', 'about', 'language', 'feedback', 'suggestion'], errors);
    if (!f) return;
    const before = errors.length;
    const id = f.text('id', { required: true, max: 80, pattern: ID_RE, patternHint: 'may only use letters, digits and . _ : -' });
    if (id && ids.has(id)) errors.push({ path: f.at('id'), message: `duplicate id "${id}"` });
    if (id) ids.add(id);
    const a = Fields.of(f.raw('about'), f.at('about'), ['date', 'session_id', 'type'], errors);
    const about = a && {
      date: a.date('date', true) ?? '',
      sessionId: a.text('session_id', { max: 80, pattern: ID_RE, patternHint: 'may only use letters, digits and . _ : -' }),
      type: a.oneOf('type', SESSION_TYPES, false),
    };
    const language = f.text('language', { required: true, max: 5, pattern: /^[a-z]{2}(-[A-Za-z]{2})?$/, patternHint: 'must be a language code like he or en' });
    const feedback = f.text('feedback', { required: true, max: 2000 });
    const suggestion = f.has('suggestion') ? parseSession(f.raw('suggestion'), f.at('suggestion'), errors, warnings) : null;
    if (suggestion && about?.date && suggestion.date <= about.date) {
      errors.push({ path: `${f.at('suggestion')}.date`, message: `must be after the workout it is about (${about.date})` });
    }
    if (errors.length === before && id && about && language && feedback) out.push({ id, about, language, feedback, suggestion });
  });
  return out;
}

/** Parse and check a steady.v1 file (a JSON string or an already-parsed value). */
export function parseImportFile(input: unknown): ParseResult {
  let raw = input;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch (e) {
      return { ok: false, errors: [{ path: '(file)', message: `not valid JSON: ${(e as Error).message}` }] };
    }
  }
  const errors: FileProblem[] = [];
  const warnings: FileProblem[] = [];
  const f = Fields.of(raw, '', ['format', 'source', 'generated_at', 'week', 'notes'], errors);
  if (!f) return { ok: false, errors: [{ path: '(file)', message: 'must be one JSON object' }] };

  if (f.raw('format') !== IMPORT_FORMAT) errors.push({ path: 'format', message: `must be "${IMPORT_FORMAT}"` });
  const source = f.text('source', { required: true, max: 60 });
  const generatedAt = f.text('generated_at', { required: true, max: 40, pattern: DATETIME_RE, patternHint: 'must be a date-time with offset, e.g. 2026-12-13T18:30:00+02:00' });
  if (generatedAt && Number.isNaN(Date.parse(generatedAt))) errors.push({ path: 'generated_at', message: 'is not a real date-time' });
  if (!f.has('week') && !f.has('notes')) errors.push({ path: '(file)', message: 'needs a week, notes, or both' });
  const week = f.has('week') ? parseWeek(f.raw('week'), errors, warnings) : null;
  const notes = f.has('notes') ? parseNotes(f.raw('notes'), errors, warnings) : [];

  if (errors.length) return { ok: false, errors };
  return { ok: true, file: { format: IMPORT_FORMAT, source: source!, generatedAt: generatedAt!, week, notes }, warnings };
}

// ---------- Preview: compare a file's week with what Steady holds ----------

/** A session as Steady holds it now. */
export interface CurrentSession extends Omit<ImportSession, 'id'> {
  dbId: string;
  /** Instinct's id from the import that created it; null for sessions added by hand. */
  externalId: string | null;
  status: 'planned' | 'done' | 'partial' | 'skipped' | 'moved';
  /** A workout was logged against it. */
  hasLog: boolean;
  /** Changed by hand in Steady since it was imported. */
  editedInSteady: boolean;
  /** Added by the owner in Steady (e.g. a gym workout started on the spot): never matched, replaced or removed by an import. */
  manual?: boolean;
}

export interface ReviewHistory {
  /** Running km last week (planned or done); null when unknown. */
  previousWeekRunKm: number | null;
  /** Longest run in the 3 weeks before this one; null when unknown. */
  longestRecentRunKm: number | null;
  /** Total planned training minutes last week; null when unknown. */
  previousWeekMinutes: number | null;
  /** Heaviest logged working load per exercise, keyed by normalizeExerciseName. */
  heaviestLoadKg: Record<string, number>;
}

export interface PreviewContext {
  /** Today's date (owner's calendar), YYYY-MM-DD. */
  today: string;
  current: CurrentSession[];
  fileHash: string;
  generatedAt: string;
  /** The last file applied for this week. */
  lastApplied: { fileHash: string; generatedAt: string } | null;
  history: ReviewHistory;
  limits?: Partial<PlanLimits>;
}

export type PreviewKind = 'added' | 'changed' | 'removed' | 'unchanged';
/** logged: never changed by an import. manual_edit / past: kept unless the owner picks the import's version. */
export type Protection = 'logged' | 'manual_edit' | 'past';

export interface FieldChange {
  field: string;
  from: unknown;
  to: unknown;
}

export interface PreviewItem {
  /** Instinct id, or db:<id> for a session that has none. */
  key: string;
  kind: PreviewKind;
  incoming: ImportSession | null;
  current: CurrentSession | null;
  changes: FieldChange[];
  protection: Protection | null;
  overridable: boolean;
  applyByDefault: boolean;
}

export interface ReviewFlag {
  code: string;
  message: string;
  /** Instinct session id the flag is about, when it is about one session. */
  key?: string;
}

export interface WeekPreview {
  weekStart: string;
  items: PreviewItem[];
  /** Big training jumps: for the owner to review, never blocking. */
  flags: ReviewFlag[];
  /** About the file itself: same file again, older file, week in the past. */
  notices: ReviewFlag[];
  counts: Record<PreviewKind, number>;
}

function comparable(s: Omit<ImportSession, 'id'>): Record<string, unknown> {
  return {
    date: s.date,
    type: s.type,
    title: s.title,
    duration_min: s.durationMin,
    start_time: s.startTime,
    intensity: s.intensity,
    notes: s.notes,
    'run.kind': s.run?.kind ?? null,
    'run.distance_km': s.run?.distanceKm ?? null,
    'run.target': s.run?.target ?? null,
    'run.structure': s.run?.structure ?? null,
    exercises: s.exercises.length ? JSON.stringify(s.exercises) : null,
  };
}

function diffFields(current: CurrentSession, incoming: ImportSession): FieldChange[] {
  const a = comparable(current);
  const b = comparable(incoming);
  const out: FieldChange[] = [];
  for (const k of Object.keys(b)) {
    if (a[k] === b[k]) continue;
    if (k === 'exercises') out.push({ field: k, from: current.exercises, to: incoming.exercises });
    else out.push({ field: k, from: a[k], to: b[k] });
  }
  return out;
}

function protectionOf(current: CurrentSession | null, date: string, today: string): Protection | null {
  if (current && (current.hasLog || ['done', 'partial', 'skipped'].includes(current.status))) return 'logged';
  if (current?.editedInSteady || current?.manual) return 'manual_edit';
  if (date < today) return 'past';
  return null;
}

function reviewFlags(week: ImportWeek, h: ReviewHistory, limits: PlanLimits): ReviewFlag[] {
  const flags: ReviewFlag[] = [];
  const runs = week.sessions.filter((s) => s.run);
  const km = Math.round(runs.reduce((a, s) => a + s.run!.distanceKm, 0) * 10) / 10;
  const pct = (x: number) => `${Math.round(x * 100)}%`;

  if (h.previousWeekRunKm && km > h.previousWeekRunKm * (1 + limits.maxWeeklyRunKmIncreasePct)) {
    flags.push({
      code: 'RUN_VOLUME_JUMP',
      message: `Running ${km} km vs ${h.previousWeekRunKm} km last week (+${pct(km / h.previousWeekRunKm - 1)}; your limit +${pct(limits.maxWeeklyRunKmIncreasePct)}).`,
    });
  }

  if (h.longestRecentRunKm && runs.length) {
    const longest = runs.reduce((a, s) => (s.run!.distanceKm > a.run!.distanceKm ? s : a));
    const allowed = Math.round(maxAllowedLongRunKm(h.longestRecentRunKm, limits) * 10) / 10;
    if (longest.run!.distanceKm > allowed) {
      flags.push({
        code: 'LONG_RUN_JUMP',
        key: longest.id,
        message: `${longest.title}: ${longest.run!.distanceKm} km vs your longest recent run of ${h.longestRecentRunKm} km (usual step up to ${allowed} km).`,
      });
    }
  }

  const hard = runs.filter((s) => HARD_RUN_TYPES.includes(s.run!.kind)).sort((a, b) => a.date.localeCompare(b.date));
  if (hard.length > limits.maxHardRunsPerWeek) {
    flags.push({ code: 'TOO_MANY_HARD_RUNS', message: `${hard.length} hard runs (tempo, intervals, race); your limit is ${limits.maxHardRunsPerWeek}.` });
  }
  for (let i = 1; i < hard.length; i++) {
    if (daysBetween(hard[i - 1]!.date, hard[i]!.date) < 2) {
      flags.push({ code: 'HARD_RUNS_BACK_TO_BACK', key: hard[i]!.id, message: `Hard runs on ${hard[i - 1]!.date} and ${hard[i]!.date} with no easy day between.` });
      break;
    }
  }

  for (const s of week.sessions) {
    for (const e of s.exercises) {
      const last = h.heaviestLoadKg[normalizeExerciseName(e.name)];
      if (e.loadKg == null || last == null) continue;
      const allowed = last + maxAllowedLoadIncrease(last, limits);
      if (e.loadKg > allowed) {
        flags.push({ code: 'LOAD_JUMP', key: s.id, message: `${e.name}: ${e.loadKg} kg vs your heaviest logged ${last} kg (usual step up to ${allowed} kg).` });
      }
    }
  }

  const minutes = week.sessions.reduce((a, s) => a + s.durationMin, 0);
  if (h.previousWeekMinutes && minutes > h.previousWeekMinutes * (1 + limits.maxWeeklyMinutesIncreasePct)) {
    flags.push({
      code: 'TIME_JUMP',
      message: `${minutes} min of training vs ${h.previousWeekMinutes} min last week (+${pct(minutes / h.previousWeekMinutes - 1)}; your limit +${pct(limits.maxWeeklyMinutesIncreasePct)}).`,
    });
  }
  return flags;
}

/** Compare an imported week with Steady's current sessions for that week. */
export function previewWeek(week: ImportWeek, ctx: PreviewContext): WeekPreview {
  const limits: PlanLimits = { ...DEFAULT_PLAN_LIMITS, ...ctx.limits };
  const unmatched = new Set(ctx.current);
  const pairs = new Map<ImportSession, CurrentSession | null>();

  // 1. Match by Instinct id.
  for (const s of week.sessions) {
    const c = ctx.current.find((x) => x.externalId === s.id && unmatched.has(x)) ?? null;
    if (c) unmatched.delete(c);
    pairs.set(s, c);
  }
  // 2. Sessions without a match: same date and type, when exactly one candidate exists.
  for (const s of week.sessions) {
    if (pairs.get(s)) continue;
    const candidates = [...unmatched].filter((x) => !x.manual && x.date === s.date && x.type === s.type && !week.sessions.some((o) => o.id === x.externalId));
    if (candidates.length === 1) {
      unmatched.delete(candidates[0]!);
      pairs.set(s, candidates[0]!);
    }
  }

  const items: PreviewItem[] = [];
  const item = (key: string, kind: PreviewKind, incoming: ImportSession | null, current: CurrentSession | null, changes: FieldChange[]) => {
    const protection = kind === 'unchanged' ? null : protectionOf(current, (current ?? incoming)!.date, ctx.today);
    const overridable = protection !== 'logged';
    items.push({ key, kind, incoming, current, changes, protection, overridable, applyByDefault: kind !== 'unchanged' && protection === null });
  };
  for (const [s, c] of pairs) {
    if (!c) item(s.id, 'added', s, null, []);
    else {
      const changes = diffFields(c, s);
      item(s.id, changes.length ? 'changed' : 'unchanged', s, c, changes);
    }
  }
  for (const c of unmatched) item(c.externalId ?? `db:${c.dbId}`, 'removed', null, c, []);
  items.sort((a, b) => ((a.incoming ?? a.current)!.date).localeCompare((b.incoming ?? b.current)!.date));

  const notices: ReviewFlag[] = [];
  if (ctx.lastApplied?.fileHash === ctx.fileHash) notices.push({ code: 'SAME_FILE', message: 'This exact file was already imported.' });
  else if (ctx.lastApplied && Date.parse(ctx.generatedAt) < Date.parse(ctx.lastApplied.generatedAt)) {
    notices.push({ code: 'OLDER_FILE', message: `This file was made ${ctx.generatedAt}, before the one already applied for this week (${ctx.lastApplied.generatedAt}).` });
  }
  if (addIsoDays(week.start, 6) < ctx.today) notices.push({ code: 'PAST_WEEK', message: `The week of ${week.start} is already over.` });

  const counts: Record<PreviewKind, number> = { added: 0, changed: 0, removed: 0, unchanged: 0 };
  for (const i of items) counts[i.kind]++;
  return { weekStart: week.start, items, flags: reviewFlags(week, ctx.history, limits), notices, counts };
}

export interface WeekResolution {
  insert: ImportSession[];
  update: { dbId: string; session: ImportSession }[];
  remove: string[];
  /** Unchanged sessions matched by date and type that should take Instinct's id. */
  link: { dbId: string; externalId: string }[];
  /** Keys of changes not applied (protected, or the owner left them). */
  kept: string[];
}

/** What confirming the preview does. `overrides`: keys the owner chose to take from the file. */
export function resolveWeekImport(preview: WeekPreview, overrides: ReadonlySet<string> = new Set()): WeekResolution {
  const r: WeekResolution = { insert: [], update: [], remove: [], link: [], kept: [] };
  for (const i of preview.items) {
    if (i.kind === 'unchanged') {
      if (i.current!.externalId !== i.incoming!.id) r.link.push({ dbId: i.current!.dbId, externalId: i.incoming!.id });
      continue;
    }
    const apply = i.applyByDefault || (i.overridable && overrides.has(i.key));
    if (!apply) {
      r.kept.push(i.key);
      continue;
    }
    if (i.kind === 'added') r.insert.push(i.incoming!);
    else if (i.kind === 'changed') r.update.push({ dbId: i.current!.dbId, session: i.incoming! });
    else r.remove.push(i.current!.dbId);
  }
  return r;
}

/** Coach Notes already imported (by id) are skipped, so importing a file twice adds nothing. */
export function previewNotes(notes: ImportNote[], existingIds: readonly string[]) {
  const known = new Set(existingIds);
  return { new: notes.filter((n) => !known.has(n.id)), alreadyImported: notes.filter((n) => known.has(n.id)) };
}
