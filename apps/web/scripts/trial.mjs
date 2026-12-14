/**
 * Dummy-data trial, end to end through the app's real server actions (the same requests the
 * browser makes). Needs: local Supabase, `pnpm build`, `pnpm start` (port 3000), root .env with a
 * dev passcode. Run on a fresh local database (supabase db reset + owner user): it imports
 * docs/examples/*.json.
 *
 *   TRIAL_PASSCODE=<dev passcode> pnpm --filter @steady/web trial
 *
 * Steps (owner's trial plan, 2026-12-13): import the dummy week; log the Monday easy run with how
 * it felt; import Instinct's Hebrew note with a suggested next run; the live plan must not change.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = (p) => fileURLToPath(new URL(`../../../${p}`, import.meta.url));
process.loadEnvFile(root('.env'));
const BASE = process.env.TRIAL_BASE_URL ?? 'http://localhost:3000';
const PASSCODE = process.env.TRIAL_PASSCODE;
const ATHLETE = process.env.STEADY_ATHLETE_ID;
const SB = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
if (!PASSCODE) throw new Error('Set TRIAL_PASSCODE');

// Action ids from the build.
const manifest = JSON.parse(readFileSync(fileURLToPath(new URL('../.next/server/server-reference-manifest.json', import.meta.url)), 'utf8'));
const actionId = (name) => Object.entries(manifest.node).find(([, v]) => v.exportedName === name)?.[0];

let cookie = '';
let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (!ok && detail !== undefined) console.log('        ', typeof detail === 'string' ? detail : JSON.stringify(detail).slice(0, 600));
}

/** Call a server action with plain JSON arguments; returns its result. */
async function call(page, name, args) {
  const res = await fetch(`${BASE}${page}`, {
    method: 'POST',
    headers: { 'Next-Action': actionId(name), 'Content-Type': 'text/plain;charset=UTF-8', Accept: 'text/x-component', Origin: BASE, Cookie: cookie },
    body: JSON.stringify(args),
  });
  return parseRsc(await res.text(), res.status);
}

/** Call a form action (args before the form, then the form fields), as useActionState does. */
async function callForm(page, name, args, fields) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(`_1_${k}`, String(v)); // React reply encoding: _<part>_<field>
  form.append('0', JSON.stringify([...args, '$K1']));
  const res = await fetch(`${BASE}${page}`, {
    method: 'POST', redirect: 'manual',
    headers: { 'Next-Action': actionId(name), Accept: 'text/x-component', Origin: BASE, Cookie: cookie },
    body: form,
  });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  return { status: res.status, redirect: res.headers.get('x-action-redirect'), body: await res.text() };
}

function parseRsc(text, status) {
  const line = text.split('\n').find((l) => l.startsWith('1:'));
  if (!line) throw new Error(`No action result (HTTP ${status}): ${text.slice(0, 300)}`);
  return JSON.parse(line.slice(2));
}

async function rest(path) {
  const r = await fetch(`${SB.url}/rest/v1/${path}`, { headers: { apikey: SB.key, Authorization: `Bearer ${SB.key}` } });
  return r.json();
}

const weekText = readFileSync(root('docs/examples/week.json'), 'utf8');
const notesText = readFileSync(root('docs/examples/notes.json'), 'utf8');
const planSnapshot = async () =>
  JSON.stringify(await rest(`planned_sessions?athlete_id=eq.${ATHLETE}&select=id,date,type,title,duration_min,distance_km,run_type,status,external_id,notes&order=date,position`));

console.log('1. Access');
{
  const r = await callForm('/unlock', 'unlock', [null], { passcode: 'wrong-passcode' });
  check('a wrong passcode does not unlock', !cookie, r.status);
  await callForm('/unlock', 'unlock', [null], { passcode: PASSCODE });
  check('the passcode unlocks this device (signed cookie set)', cookie.startsWith('steady_unlocked=v1.'), cookie.slice(0, 30));
  const today = await fetch(`${BASE}/`, { headers: { Cookie: cookie }, redirect: 'manual' });
  check('Today opens with the cookie', today.status === 200, today.status);
}

console.log('2. Import the dummy week');
let monRunId;
{
  const p = await call('/plan/import', 'previewImport', [weekText]);
  check('preview: 8 new sessions, nothing else', p.ok && p.week.counts.added === 8 && p.week.counts.changed === 0, p);
  check('preview: no big-jump flags for the usual week', p.ok && p.week.flags.length === 0, p.week?.flags);
  const before = await planSnapshot();
  check('preview saves nothing to the plan', before === '[]', before.slice(0, 200));
  const c = await call('/plan/import', 'confirmImport', [p.importId, []]);
  check('confirm applies 8 new sessions', c.ok && c.inserted === 8, c);
  const sessions = JSON.parse(await planSnapshot());
  check('the plan now has 8 sessions of all four types', sessions.length === 8 && new Set(sessions.map((s) => s.type)).size === 4, sessions.length);
  monRunId = sessions.find((s) => s.external_id === 'w51-mon-run')?.id;

  const again = await call('/plan/import', 'previewImport', [weekText]);
  check('the same file again: 0 changes and a "same file" notice',
    again.ok && again.week.counts.unchanged === 8 && again.week.notices.some((n) => n.code === 'SAME_FILE'), again.week);
  await call('/plan/import', 'discardImport', [again.importId]);
}

console.log('3. Log the Monday easy run');
{
  const r = await callForm(`/session/${monRunId}`, 'logActivity', [monRunId, null], {
    status: 'done', distance_km: '5.1', duration_min: '34', avg_hr: '142', rpe: '4', feel: 'just_right',
    notes: 'הרגליים הרגישו כבדות אחרי הפילאטיס',
  });
  check('log saved (redirect back to the session)', r.redirect?.includes(`/session/${monRunId}`) ?? false, r.status);
  const [log] = await rest(`workout_logs?planned_session_id=eq.${monRunId}&select=distance_km,duration_min,rpe,overall_feel,notes,type`);
  check('what was done is stored: 5.1 km, 34 min, effort 4, just right, Hebrew note',
    Number(log?.distance_km) === 5.1 && log?.duration_min === 34 && log?.rpe === 4 && log?.overall_feel === 'just_right' && log?.notes?.includes('פילאטיס'), log);
  const bad = await callForm(`/session/${monRunId}`, 'logActivity', [monRunId, null], { status: 'done', distance_km: '5k' });
  check('a distance written as "5k" is refused', bad.body.includes('distance_km must be'), bad.body.slice(0, 200));
}

console.log('4. Instinct\'s Coach Note (Hebrew) with a suggested next run');
{
  const before = await planSnapshot();
  const p = await call('/plan/import', 'previewImport', [notesText]);
  check('preview: 1 new note, no plan changes', p.ok && p.notes.new.length === 1 && p.week === null, p);
  const c = await call('/plan/import', 'confirmImport', [p.importId, []]);
  check('confirm adds the note', c.ok && c.notesAdded === 1, c);
  check('the live plan did not change', (await planSnapshot()) === before);
  const [note] = await rest(`coach_notes?athlete_id=eq.${ATHLETE}&select=language,feedback,suggestion,suggestion_status,planned_session_id,workout_log_id`);
  check('note is linked to the Monday run and its log', note?.planned_session_id === monRunId && !!note?.workout_log_id, note);
  check('the suggestion is only proposed (Wednesday 5.5 km intervals)', note?.suggestion_status === 'proposed' && note?.suggestion?.run?.distanceKm === 5.5, note?.suggestion_status);
  const page = await (await fetch(`${BASE}/coach`, { headers: { Cookie: cookie } })).text();
  check('Coach Notes shows the Hebrew feedback right-to-left, apart from the plan',
    page.includes('ריצה קלה טובה') && page.includes('dir="auto"') && page.includes('NOT IN YOUR PLAN'));
}

console.log('5. An updated week cannot overwrite the logged run');
{
  const raw = JSON.parse(weekText);
  raw.generated_at = '2026-12-14T21:00:00+02:00';
  raw.week.sessions.find((s) => s.id === 'w51-mon-run').run.distance_km = 7;
  raw.week.sessions.find((s) => s.id === 'w51-wed-run').run.distance_km = 6.5;
  const p = await call('/plan/import', 'previewImport', [JSON.stringify(raw)]);
  const mon = p.week?.items.find((i) => i.key === 'w51-mon-run');
  check('preview marks the logged Monday run as kept', mon?.protection === 'logged' && mon?.overridable === false, mon);
  const c = await call('/plan/import', 'confirmImport', [p.importId, ['w51-mon-run']]);
  check('confirm (even asking for Monday) updates only Wednesday', c.ok && c.updated === 1 && c.kept === 1, c);
  const [mondayRun] = await rest(`planned_sessions?id=eq.${monRunId}&select=distance_km`);
  check('Monday run still 5 km', Number(mondayRun?.distance_km) === 5, mondayRun);
}

console.log('6. A gym workout started on the spot (not planned by Instinct)');
{
  const form = new FormData();
  for (const [k, v] of [['title', 'Gym workout'], ['exercise', 'split_squat'], ['exercise', 'plank'], ['custom', 'Leg press'], ['custom', '']]) form.append(`_1_${k}`, v);
  form.append('0', JSON.stringify([null, '$K1']));
  const res = await fetch(`${BASE}/workout/new`, {
    method: 'POST', redirect: 'manual',
    headers: { 'Next-Action': actionId('startGymWorkout'), Accept: 'text/x-component', Origin: BASE, Cookie: cookie }, body: form,
  });
  const to = res.headers.get('x-action-redirect') ?? '';
  const sessionId = /\/session\/([0-9a-f-]{36})\/log/.exec(to)?.[1];
  check('starting a gym workout opens the logger', !!sessionId, `${res.status} ${to}`);
  const [s] = await rest(`planned_sessions?id=eq.${sessionId}&select=type,source,title,planned_exercises(name,exercise_id,position,rep_min,duration_s),workout_logs(id)`);
  const ex = [...(s?.planned_exercises ?? [])].sort((a, b) => a.position - b.position);
  check('it is a strength session marked as added by you, with today\'s exercises in order',
    s?.type === 'strength' && s?.source === 'manual' && ex.map((e) => e.name).join('|') === 'Bulgarian split squat|Plank|Leg press'
      && ex[1].duration_s === 30 && ex[2].exercise_id === null, s);
  const logId = s?.workout_logs?.[0]?.id;
  const saved = await call(`/session/${sessionId}/log`, 'saveSet', [{
    workoutLogId: logId, exerciseId: 'split_squat', exerciseName: 'Bulgarian split squat', setNumber: 1, loadKg: 16, reps: 8, durationS: null, effort: 'good', clientId: 'trial-set-0001',
  }]);
  await call(`/session/${sessionId}/log`, 'saveSet', [{
    workoutLogId: logId, exerciseId: 'split_squat', exerciseName: 'Bulgarian split squat', setNumber: 1, loadKg: 16, reps: 9, durationS: null, effort: 'hard', clientId: 'trial-set-0001',
  }]);
  const sets = await rest(`set_logs?workout_log_id=eq.${logId}&select=reps,effort`);
  check('a set is saved, and saving it again updates it instead of adding one', saved.ok && sets.length === 1 && sets[0].reps === 9 && sets[0].effort === 'hard', sets);
  const fin = await callForm(`/session/${sessionId}/log`, 'finishWorkout', [sessionId], { feel: 'just_right', rpe: '7', notes: '' });
  const [after] = await rest(`planned_sessions?id=eq.${sessionId}&select=status`);
  check('finishing marks it done', fin.redirect?.includes(`/session/${sessionId}`) && after?.status === 'done', { fin: fin.status, after });
}

console.log('7. A run that was not in the plan');
{
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: process.env.STEADY_TIMEZONE || 'Asia/Jerusalem' }).format(new Date());
  const r = await callForm('/workout/new', 'logUnplannedWorkout', [null], {
    type: 'run', date: today, title: '', distance_km: '6.2', kind: 'easy', duration_min: '40', avg_hr: '', rpe: '5', feel: 'just_right', notes: 'ריצה ספונטנית',
  });
  const id = /\/session\/([0-9a-f-]{36})/.exec(r.redirect ?? '')?.[1];
  const [s] = await rest(`planned_sessions?id=eq.${id}&select=type,source,status,distance_km,workout_logs(distance_km,duration_min,rpe,notes)`);
  check('saved as a done run added by you, with what you did',
    s?.type === 'run' && s?.source === 'manual' && s?.status === 'done' && Number(s?.workout_logs?.[0]?.distance_km) === 6.2 && s?.workout_logs?.[0]?.notes === 'ריצה ספונטנית', s ?? r.body.slice(0, 200));
  const tap = await callForm('/workout/new', 'logUnplannedWorkout', [null], { type: 'run', date: today });
  const tapId = /\/session\/([0-9a-f-]{36})/.exec(tap.redirect ?? '')?.[1];
  const [t] = await rest(`planned_sessions?id=eq.${tapId}&select=type,source,status,run_type,distance_km,workout_logs(distance_km,duration_min)`);
  check('one tap "I ran today" saves a done run with no numbers yet',
    t?.type === 'run' && t?.status === 'done' && t?.run_type === null && t?.distance_km === null && t?.workout_logs?.[0]?.distance_km === null, t ?? tap.body.slice(0, 200));
  const page = await (await fetch(`${BASE}/session/${tapId}`, { headers: { Cookie: cookie } })).text();
  check('its page opens and says it was added by you', page.includes('Added by you'));
  const bad = await callForm('/workout/new', 'logUnplannedWorkout', [null], { type: 'yoga', date: today });
  check('yoga still needs a time', bad.body.includes('How long was it'), bad.body.slice(0, 200));
}

console.log('7b. Gym: pick upper or lower, Steady builds the workout');
{
  const start = async (focus) => {
    const r = await callForm('/workout/new', 'startGymWorkout', [null], { focus });
    const id = /\/session\/([0-9a-f-]{36})\/log/.exec(r.redirect ?? '')?.[1];
    const [s] = await rest(`planned_sessions?id=eq.${id}&select=id,title,duration_min,source,planned_exercises(exercise_id,position,sets,rep_min,rep_max,duration_s,load_kg),workout_logs(id)`);
    return { id, s, ex: [...(s?.planned_exercises ?? [])].sort((a, b) => a.position - b.position) };
  };
  const a = await start('lower');
  check('Lower body: warm-up then 5 exercises, about 45 min, opens the logger',
    a.s?.title === 'Lower body' && a.s?.duration_min === 45 && a.ex.length === 6 && a.ex[0].exercise_id === 'warmup_flow' && a.ex[1].exercise_id === 'leg_press' && a.ex[1].load_kg === null,
    a.ex.map((e) => e.exercise_id));
  // Do the leg press at 40 kg and hit 12 reps on all three sets, then finish.
  for (const n of [1, 2, 3]) {
    await call(`/session/${a.id}/log`, 'saveSet', [{ workoutLogId: a.s.workout_logs[0].id, exerciseId: 'leg_press', exerciseName: 'Leg press', setNumber: n, loadKg: 40, reps: 12, durationS: null, effort: 'good', clientId: `trial-lp-${n}` }]);
  }
  await callForm(`/session/${a.id}/log`, 'finishWorkout', [a.id], { feel: 'just_right', rpe: '6', notes: '' });
  const b = await start('lower');
  check('the next Lower body alternates the exercises', b.ex[1]?.exercise_id === 'goblet_squat' && b.ex[2]?.exercise_id === 'hip_thrust', b.ex.map((e) => e.exercise_id));
  await callForm(`/session/${b.id}/log`, 'finishWorkout', [b.id], { feel: 'just_right', rpe: '6', notes: '' });
  const c = await start('lower');
  check('back to leg press, one step heavier after hitting 12 reps on every set (40 → 45 kg)', c.ex[1]?.exercise_id === 'leg_press' && Number(c.ex[1]?.load_kg) === 45, c.ex[1]);
  await callForm(`/session/${c.id}/log`, 'finishWorkout', [c.id], { feel: 'just_right', rpe: '6', notes: '' });
  const u = await start('upper');
  check('Upper body: chest press, pulldown, shoulder press, row, face pull',
    u.ex.slice(1).map((e) => e.exercise_id).join(',') === 'chest_press_machine,lat_pulldown,machine_shoulder_press,seated_cable_row,face_pull', u.ex.map((e) => e.exercise_id));
  await callForm(`/session/${u.id}/log`, 'finishWorkout', [u.id], { feel: 'just_right', rpe: '6', notes: '' });
}

console.log('8. Route 3: copy the summary to the Instinct chat, paste the reply back');
{
  const page = await (await fetch(`${BASE}/session/${monRunId}`, { headers: { Cookie: cookie } })).text();
  check('the logged run shows a summary to copy, with what was done and how it felt',
    page.includes('Steady workout log') && page.includes('Done: 5.1 km · 34 min · 6:40 /km · avg HR 142 · effort 4/10 · felt just right')
      && page.includes('Copy summary') && page.includes('sms:&amp;body='));
  const before = await planSnapshot();
  const reply = 'ריצה טובה. הדופק נשאר נמוך והקצב נכון לריצה קלה.';
  const fields = { session: monRunId, feedback: reply, suggestion: 'ביום רביעי: 5 חזרות של 400 מ׳ במקום 6.' };
  const r = await callForm('/coach/new', 'addPastedNote', [null], fields);
  check('pasting Instinct\'s reply saves it (back to Coach Notes)', (r.redirect ?? '').includes('/coach'), r.body.slice(0, 200));
  const notes = await rest(`coach_notes?athlete_id=eq.${ATHLETE}&source=eq.pasted&select=language,feedback,suggestion_text,suggestion_status,planned_session_id,workout_log_id`);
  const n = notes[0];
  check('the reply is linked to that run and its log, in Hebrew, suggestion only proposed',
    notes.length === 1 && n.planned_session_id === monRunId && !!n.workout_log_id && n.language === 'he' && n.feedback === reply && n.suggestion_status === 'proposed', notes);
  check('the plan did not change', (await planSnapshot()) === before);
  const again = await callForm('/coach/new', 'addPastedNote', [null], fields);
  check('pasting the same reply twice is refused', again.body.includes('already saved'), again.body.slice(0, 200));
  const coach = await (await fetch(`${BASE}/coach`, { headers: { Cookie: cookie } })).text();
  check('Coach Notes shows it right-to-left with the suggestion apart from the plan', coach.includes('הדופק נשאר נמוך') && coach.includes('from the chat') && coach.includes('5 חזרות'));
}

console.log('9. Claude proposes next week; the owner reviews and confirms in the app');
{
  // What the coach tool propose_week stores (apps/coach); here written directly, on dummy data.
  const next = '2026-12-21';
  const file = {
    format: 'steady.v1', source: 'Claude', generated_at: new Date().toISOString(),
    week: { start: next, summary: 'Dummy proposal', sessions: [
      { id: 'c-w52-mon-run', date: next, type: 'run', title: 'Easy run', duration_min: 30, run: { kind: 'easy', distance_km: 4.5 } },
    ] },
  };
  const ins = await fetch(`${SB.url}/rest/v1/plan_imports`, {
    method: 'POST',
    headers: { apikey: SB.key, Authorization: `Bearer ${SB.key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ athlete_id: ATHLETE, file_hash: 'trial-proposal', source: 'Claude', generated_at: file.generated_at, week_start: next, raw: file, proposal: true }),
  });
  const [row] = await ins.json();
  const plan = await (await fetch(`${BASE}/plan`, { headers: { Cookie: cookie } })).text();
  check('Plan shows "Review Claude\'s plan"', plan.includes('Review Claude') && plan.includes(`/plan/review/${row?.id}`));
  const before = await rest(`planned_sessions?athlete_id=eq.${ATHLETE}&date=eq.${next}&select=id`);
  const review = await (await fetch(`${BASE}/plan/review/${row?.id}`, { headers: { Cookie: cookie } })).text();
  check('the review page shows the proposed run before anything changes', review.includes('Easy run') && /From (<!-- -->)?Claude/.test(review) && before.length === 0, before);
  const c = await call(`/plan/review/${row?.id}`, 'confirmImport', [row?.id, []]);
  const after = await rest(`planned_sessions?athlete_id=eq.${ATHLETE}&date=eq.${next}&select=title,distance_km`);
  check('confirming adds it to the plan', c.ok && c.inserted === 1 && after.length === 1 && Number(after[0].distance_km) === 4.5, { c, after });
  const gone = await (await fetch(`${BASE}/plan`, { headers: { Cookie: cookie } })).text();
  check('the banner is gone once confirmed', !gone.includes('Review Claude'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
