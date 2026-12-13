/**
 * Phase 2 acceptance smoke test for the coach tools.
 *
 * Plays the coach against a running server (pnpm --filter @steady/mcp dev) and a dev
 * database, then plays the owner to clean up (resume coach, clear the test flag).
 * Run: pnpm --filter @steady/mcp smoke
 * Never run against production: it writes plans, targets, messages and a test concern.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createClient } from '@supabase/supabase-js';

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`Missing env ${k}`);
  return v;
};
const port = process.env.MCP_PORT ?? '8787';
const base = `http://127.0.0.1:${port}`;
const secret = env('MCP_SECRET');
const athleteId = env('STEADY_ATHLETE_ID');
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const EXPECTED_TOOLS = [
  'get_athlete_overview', 'get_training_history', 'get_garmin_activities', 'get_daily_health',
  'get_nutrition_log', 'get_checkins', 'get_plan', 'get_exercise_library', 'get_messages',
  'get_coach_log', 'suggest_progression', 'calculate_nutrition_targets', 'draft_week', 'check_plan',
  'publish_week', 'update_session', 'set_nutrition_targets', 'send_message', 'mark_workout_reviewed',
  'flag_concern', 'request_checkin',
];

let passed = 0;
const failures: string[] = [];
function check(label: string, cond: boolean, detail?: unknown) {
  if (cond) {
    passed++;
    console.log(`  PASS  ${label}`);
  } else {
    failures.push(label);
    console.log(`  FAIL  ${label}${detail === undefined ? '' : `\n        ${JSON.stringify(detail).slice(0, 400)}`}`);
  }
}

const client = new Client({ name: 'steady-smoke', version: '0.1.0' });
async function call(name: string, args: Record<string, unknown> = {}) {
  const res: any = await client.callTool({ name, arguments: args });
  const text: string = res.content?.[0]?.text ?? '';
  let data: any = text;
  try {
    data = JSON.parse(text);
  } catch {
    const nl = text.indexOf('\n');
    if (nl > 0) {
      try {
        data = { message: text.slice(0, nl), ...JSON.parse(text.slice(nl + 1)) };
      } catch { /* plain text */ }
    }
  }
  return { isError: Boolean(res.isError), text, data };
}

/** Next Monday strictly after today (UTC), so every session is "upcoming". */
function nextMonday(): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  do d.setUTCDate(d.getUTCDate() + 1); while (d.getUTCDay() !== 1);
  return d.toISOString().slice(0, 10);
}
const plus = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const ex = (exercise_id: string, sets = 3) => ({ exercise_id, sets, rep_min: 8, rep_max: 12 });

async function main() {
  const startedAt = new Date().toISOString();
  const week = nextMonday();
  console.log(`Steady coach tools smoke test against ${base}, week ${week}\n`);

  console.log('1. Security');
  const wrong = await fetch(`${base}/mcp/not-the-secret`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  check('wrong secret path is rejected with 404', wrong.status === 404, wrong.status);

  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp/${secret}`)));

  console.log('2. Tools list');
  const names = (await client.listTools()).tools.map((t) => t.name);
  const missing = EXPECTED_TOOLS.filter((n) => !names.includes(n));
  check(`all ${EXPECTED_TOOLS.length} tools from the brief are listed`, missing.length === 0 && names.length === EXPECTED_TOOLS.length, { count: names.length, missing });

  console.log('3. Reads and calculations');
  const overview = await call('get_athlete_overview');
  check('get_athlete_overview works', !overview.isError, overview.text);
  check('overview shows the guardrail limits in force', overview.data?.guardrail_limits?.in_force?.plan?.maxSetsPerSession === 30, overview.data?.guardrail_limits);
  const lib = await call('get_exercise_library');
  check('get_exercise_library returns exercises', !lib.isError && JSON.stringify(lib.data).includes('goblet_squat'), lib.text.slice(0, 200));
  const calc = await call('calculate_nutrition_targets');
  const t = calc.data?.targets;
  check('nutrition matches the brief worked example (2340 kcal, 148 P, 280 C, 70 F)',
    t?.kcal === 2340 && t?.proteinG === 148 && t?.carbsG === 280 && t?.fatG === 70, t ?? calc.text);
  const meals: any[] = calc.data?.per_meal?.rest_day ?? [];
  const sum = (k: string) => meals.reduce((a, m) => a + (m[k] ?? m.targets?.[k] ?? 0), 0);
  check('per-meal split adds up to the daily totals', meals.length === 3 && sum('kcal') === 2340 && sum('proteinG') === 148, meals);

  console.log('4. Valid week: draft, check, publish');
  const good = await call('draft_week', {
    week_start: week,
    summary: 'Three full-body-ish sessions to build the habit and baseline strength.',
    why: 'First week: establish a steady routine.',
    science: 'Three sessions a week with 2-3 sets per exercise gives enough stimulus to build strength while leaving rest days for recovery.',
    sessions: [
      { date: week, title: 'Lower body A', purpose: 'Squat and hinge basics', duration_min: 40, exercises: [ex('goblet_squat'), ex('rdl_db'), ex('dead_bug')] },
      { date: plus(week, 2), title: 'Upper body', purpose: 'Push and pull basics', duration_min: 40, exercises: [ex('db_bench'), ex('one_arm_row'), ex('db_shoulder_press', 2)] },
      { date: plus(week, 4), title: 'Full body', purpose: 'Single leg and back', duration_min: 40, exercises: [ex('split_squat'), ex('lat_pulldown'), ex('hip_thrust')] },
    ],
  });
  check('valid draft passes guardrails', !good.isError && good.data?.guardrails?.ok === true, good.data?.guardrails ?? good.text);
  const goodId: string = good.data?.plan_id;
  const recheck = await call('check_plan', { plan_id: goodId });
  check('check_plan re-runs guardrails: ok', recheck.data?.ok === true, recheck.text);
  const pub = await call('publish_week', { plan_id: goodId });
  check('publish_week publishes the valid plan', !pub.isError && pub.data?.status === 'published', pub.text);
  const plan = await call('get_plan', { week_start: week });
  check('get_plan shows the published week with 3 sessions', JSON.stringify(plan.data).includes(goodId) && (plan.data?.sessions?.length ?? plan.data?.plan?.sessions?.length ?? 3) === 3, plan.text.slice(0, 300));

  console.log('5. Violating week is refused');
  const bad = await call('draft_week', {
    week_start: week,
    summary: 'Too much: four sessions for a three-day athlete.',
    why: 'Smoke test of a plan that breaks the rules.',
    science: 'This plan exceeds the athlete\'s chosen days and session length, so guardrails must refuse it.',
    sessions: [0, 1, 3, 5].map((d, i) => ({
      date: plus(week, d), title: `Session ${i + 1}`, purpose: 'Too many sessions', duration_min: i === 0 ? 60 : 40,
      exercises: [ex('goblet_squat'), ex('db_bench')],
    })),
  });
  const codes: string[] = (bad.data?.guardrails?.violations ?? []).map((v: any) => v.code);
  check('violating draft reports TOO_MANY_SESSIONS and SESSION_TOO_LONG', codes.includes('TOO_MANY_SESSIONS') && codes.includes('SESSION_TOO_LONG'), codes);
  const badPub = await call('publish_week', { plan_id: bad.data?.plan_id });
  check('publish_week refuses the violating plan', badPub.isError && /refused/i.test(badPub.text), badPub.text.slice(0, 200));
  const badRow = await db.from('plans').select('status').eq('id', bad.data?.plan_id).single();
  check('refused plan stays a draft', badRow.data?.status === 'draft', badRow.data);

  console.log('5b. Owner limits');
  await db.from('settings').update({ limits: { plan: { maxSetsPerSession: 5, maxWeeksWithoutDeload: 999 } } }).eq('athlete_id', athleteId);
  const strict = await call('draft_week', {
    week_start: plus(week, 7), summary: 'Normal week under a strict owner limit.', why: 'Smoke test of owner limits.',
    science: 'The owner lowered the max sets per session, so a normal 9-set session must now be refused.',
    sessions: [{ date: plus(week, 7), title: 'Lower body A', purpose: 'Owner limit test', duration_min: 40, exercises: [ex('goblet_squat'), ex('rdl_db'), ex('dead_bug')] }],
  });
  const strictCodes: string[] = (strict.data?.guardrails?.violations ?? []).map((v: any) => v.code);
  check('owner limit (max 5 sets per session) is applied by the guardrails', strictCodes.includes('SESSION_TOO_MANY_SETS'), strictCodes);
  const ov2 = await call('get_athlete_overview');
  const ignored: string[] = ov2.data?.guardrail_limits?.ignored_owner_values ?? [];
  check('an out-of-range owner value is ignored and reported', ignored.some((p) => p.includes('maxWeeksWithoutDeload')), ignored);
  await db.from('settings').update({ limits: {} }).eq('athlete_id', athleteId);

  console.log('6. update_session');
  const firstSession = await db.from('planned_sessions').select('id').eq('plan_id', goodId).eq('athlete_id', athleteId).order('date').limit(1).single();
  const sid = firstSession.data?.id;
  const shorter = await call('update_session', { session_id: sid, duration_min: 35, why: 'Shorter Monday to ease in.', science: 'Starting slightly shorter lowers soreness in week one, which makes it easier to keep going.' });
  check('update_session accepts a valid change', !shorter.isError && shorter.data?.updated === true, shorter.text);
  const tooLong = await call('update_session', { session_id: sid, duration_min: 90, why: 'Smoke test: too long.', science: 'Ninety minutes is above the athlete\'s session limit, so this must be refused.' });
  check('update_session refuses a session over the athlete\'s limit', tooLong.isError && /refused/i.test(tooLong.text), tooLong.text.slice(0, 200));

  console.log('7. Nutrition targets');
  const setT = await call('set_nutrition_targets', { kcal: 2340, protein_g: 148, carbs_g: 280, fat_g: 70, why: 'Starting targets for fat loss.', science: 'A 15% deficit from estimated daily burn loses fat steadily while protein at 1.8 g/kg protects muscle.' });
  check('set_nutrition_targets saves the calculated targets', !setT.isError && setT.data?.saved === true, setT.text);
  const cut = await call('set_nutrition_targets', { kcal: 1870, protein_g: 148, carbs_g: 163, fat_g: 60, why: 'Smoke test: too big a cut.', science: 'A 20% drop in one step is above the 10% limit, so guardrails must refuse it.' });
  check('set_nutrition_targets refuses a >10% change', cut.isError && /refused/i.test(cut.text), cut.text.slice(0, 200));

  console.log('8. Messages and check-in');
  const msg = await call('send_message', { kind: 'chat', body: 'Smoke test message from Coach.' });
  check('send_message sends', !msg.isError && msg.data?.sent === true, msg.text);
  const ci = await call('request_checkin', { week_start: week });
  check('request_checkin opens a check-in', !ci.isError && ci.data?.opened === true, ci.text);
  const log = await db.from('workout_logs').insert({ athlete_id: athleteId, started_at: new Date().toISOString() }).select('id').single();
  const rev = await call('mark_workout_reviewed', { workout_log_id: log.data?.id });
  check('mark_workout_reviewed marks the workout', !rev.isError && rev.data?.reviewed === true, rev.text);

  console.log('9. Red flag pauses the coach');
  const flag = await call('flag_concern', { category: 'injury', description: 'Smoke test: sharp knee pain reported.' });
  check('flag_concern records the concern and pauses the coach', !flag.isError && flag.data?.coach_paused === true, flag.text);
  const whilePaused = await call('draft_week', {
    week_start: plus(week, 7), summary: 'Should be refused while paused.', why: 'Smoke test while paused.',
    science: 'The coach is paused after a red flag, so no plan changes are allowed until the owner resumes it.',
    sessions: [{ date: plus(week, 7), title: 'Paused test', purpose: 'Must be refused', duration_min: 30, exercises: [ex('goblet_squat')] }],
  });
  check('draft_week is refused while the coach is paused', whilePaused.isError && /COACH_PAUSED/.test(whilePaused.text), whilePaused.text.slice(0, 200));
  const kind = await call('send_message', { kind: 'chat', body: 'I have paused your plan; the owner will review. Rest up.' });
  check('a paused coach can still send a chat message', !kind.isError && kind.data?.sent === true, kind.text.slice(0, 200));
  const recap = await call('send_message', { kind: 'weekly_recap', body: 'Smoke test recap while paused.' });
  check('a paused coach cannot send other kinds of message', recap.isError && /COACH_PAUSED/.test(recap.text), recap.text.slice(0, 200));

  console.log('10. Audit trail (coach_changes)');
  const changes = await db.from('coach_changes').select('tool').eq('athlete_id', athleteId).gte('created_at', startedAt);
  const recorded = new Set((changes.data ?? []).map((r: any) => r.tool));
  for (const tool of ['draft_week', 'publish_week', 'update_session', 'set_nutrition_targets', 'send_message', 'request_checkin', 'mark_workout_reviewed', 'flag_concern']) {
    check(`${tool} is recorded in coach_changes`, recorded.has(tool), [...recorded]);
  }
  const refusedLogged = (changes.data ?? []).filter((r: any) => r.tool === 'update_session').length;
  check('refused update_session is NOT recorded (only the accepted one)', refusedLogged === 1, refusedLogged);

  // Owner cleanup: resume the coach and clear the test flag (console actions, not tools).
  await db.from('coach_state').update({ paused: false, paused_reason: null }).eq('athlete_id', athleteId);
  await db.from('health_flags').update({ status: 'cleared', cleared_at: new Date().toISOString() }).eq('athlete_id', athleteId).eq('status', 'open').like('description', 'Smoke test%');
  await db.from('concerns').update({ status: 'resolved', resolved_at: new Date().toISOString() }).eq('athlete_id', athleteId).eq('status', 'open').like('source_text', 'Smoke test%');

  await client.close();
  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) {
    console.log('Failed:\n' + failures.map((f) => `  - ${f}`).join('\n'));
    process.exitCode = 1;
  }
}

main().catch(async (e) => {
  console.error(e);
  await client.close().catch(() => {});
  process.exitCode = 1;
});
