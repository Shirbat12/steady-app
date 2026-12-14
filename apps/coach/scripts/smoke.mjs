/**
 * Smoke test for the coach tools, on dummy data: starts the server over stdio the way Claude
 * does and calls each tool. Needs local Supabase and the root .env. Leaves a dummy proposal and
 * a dummy note behind (fine on a local test database).
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

let passed = 0, failed = 0;
const check = (name, cond, info) => {
  if (cond) { passed++; console.log(`  PASS  ${name}`); } else { failed++; console.log(`  FAIL  ${name}`); if (info !== undefined) console.log('        ', JSON.stringify(info).slice(0, 400)); }
};

const client = new Client({ name: 'smoke', version: '1' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: ['--env-file=../../.env', 'dist/server.js'], cwd: process.cwd(), stderr: 'inherit' }));
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content?.[0]?.text ?? '';
  let data = null; try { data = JSON.parse(text); } catch {}
  return { error: !!r.isError, text, data };
};

const tools = (await client.listTools()).tools.map((t) => t.name).sort();
check('six tools', tools.join(',') === 'add_coach_note,get_exercise_library,get_overview,get_plan_format,get_workouts,propose_week', tools);

const o = await call('get_overview');
check('overview reads today, this week and recent workouts', !o.error && /^\d{4}-\d{2}-\d{2}$/.test(o.data?.today) && Array.isArray(o.data?.this_week), o.text.slice(0, 300));
const lib = await call('get_exercise_library');
check('library includes the gym machines', lib.data?.some((e) => e.id === 'leg_press'));
check('the plan format is readable', (await call('get_plan_format')).text.includes('steady.v1'));
check('a range over 92 days is refused', (await call('get_workouts', { from: '2026-01-01', to: '2026-12-31' })).error);

const session = [...(o.data?.this_week ?? []), ...(o.data?.last_3_weeks_before_this_one ?? [])].find((s) => s.done);
const note = session
  ? await call('add_coach_note', { session_id: session.session_id, feedback: 'Dummy: nice and easy, keep it there.', suggestion: 'Dummy: 20 min easy tomorrow.' })
  : await call('add_coach_note', { about_date: o.data.today, feedback: 'Dummy note about the week.' });
check('a Coach Note is saved', !note.error && note.data?.saved, note.text);
check('a note needs a workout or a date', (await call('add_coach_note', { feedback: 'x' })).error);

const next = new Date(Date.parse(`${o.data.this_week_starts}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
const file = {
  format: 'steady.v1', source: 'Claude', generated_at: new Date().toISOString(),
  week: { start: next, summary: 'Dummy proposal', sessions: [
    { id: 'c-dummy-run', date: next, type: 'run', title: 'Easy run', duration_min: 30, run: { kind: 'easy', distance_km: 4.5 } },
    { id: 'c-dummy-gym', date: new Date(Date.parse(`${next}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10), type: 'strength', title: 'Lower body', duration_min: 45,
      exercises: [{ name: 'Leg press', sets: 3, reps_min: 8, reps_max: 12 }, { name: 'Plank', sets: 3, duration_s: 30 }] },
  ] },
};
const prop = await call('propose_week', { file: JSON.stringify(file) });
check('a valid week is saved as a proposal, not applied', !prop.error && prop.data?.saved && prop.data?.week_start === next, prop.text);
const bad = await call('propose_week', { file: JSON.stringify({ ...file, week: { ...file.week, sessions: [{ ...file.week.sessions[0], run: { kind: 'easy', distance_km: 4.5, distance_miles: 3 } }] } }) });
check('a file with problems is refused with the reasons', bad.error && bad.text.includes('problems'), bad.text.slice(0, 200));
const again = await call('propose_week', { file: JSON.stringify({ ...file, generated_at: new Date(Date.now() + 1000).toISOString() }) });
const o2 = await call('get_overview');
check('a newer proposal for the same week replaces the waiting one', !again.error && o2.data?.proposals_waiting_for_owner?.filter((p) => p.week_start === next).length === 1, o2.data?.proposals_waiting_for_owner);
check('the plan itself is unchanged (no sessions next week yet)', (o2.data?.next_week ?? []).every((s) => !String(s.title).includes('Dummy')) && !(o2.data?.next_week ?? []).some((s) => s.planned?.run?.distance_km === 4.5));

await client.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
