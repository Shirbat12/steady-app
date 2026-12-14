import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { parseImportFile } from '@steady/core';
import { z } from 'zod';
import { overview, workouts } from './data.js';
import { addDays, athleteId, db, must, today } from './db.js';

/**
 * Steady coach tools for Claude (local stdio MCP server). Claude reads the journal and writes
 * Coach Notes and proposed weeks. It never changes the plan: a proposed week waits in the app
 * until the owner reviews it (same checks and review flags as an imported file) and confirms.
 */

const ok = (data: unknown): CallToolResult => ({ content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }] });
const fail = (message: string, data?: unknown): CallToolResult => ({
  isError: true,
  content: [{ type: 'text', text: data === undefined ? message : `${message}\n${JSON.stringify(data, null, 2)}` }],
});
function safe<A>(fn: (args: A) => Promise<CallToolResult>) {
  return async (args: A) => {
    try { return await fn(args); } catch (e) { return fail(e instanceof Error ? e.message : String(e)); }
  };
}

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');
const HEBREW = /[֐-׿]/;
const readOnly = { readOnlyHint: true, openWorldHint: false } as const;

const server = new McpServer(
  { name: 'steady-coach', version: '0.2.0' },
  {
    instructions:
      'Coach tools for Steady, the owner\'s personal training journal. Start with get_overview. ' +
      'Facts only from the tools: never invent numbers. Notes go in add_coach_note; a new or changed week goes in propose_week, ' +
      'which the owner reviews and confirms in the app. You cannot change the plan directly.',
  },
);

server.registerTool('get_overview', {
  title: 'Overview',
  description: 'Start here. Today\'s date, the athlete profile and goals (race, weekly running), active injuries, this week and next week (planned and done), the 3 weeks before this one, recent Coach Notes, and any of your proposals still waiting for the owner.',
  inputSchema: {},
  annotations: readOnly,
}, safe(async () => ok(await overview())));

server.registerTool('get_workouts', {
  title: 'Workouts in a date range',
  description: 'Planned and done sessions between two dates (inclusive, at most 92 days): run numbers, sets per exercise, effort (RPE 1-10), how it felt, notes.',
  inputSchema: { from: DATE, to: DATE },
  annotations: readOnly,
}, safe(async ({ from, to }: { from: string; to: string }) => {
  if (to < from || Date.parse(to) - Date.parse(from) > 92 * 86_400_000) return fail('Range: from <= to, at most 92 days.');
  return ok(await workouts(from, to));
}));

server.registerTool('get_exercise_library', {
  title: 'Exercise library',
  description: 'Exercises Steady knows (id, name, pattern, equipment, level, cues). Use these names in strength sessions so the app links them and shows the cues.',
  inputSchema: {},
  annotations: readOnly,
}, safe(async () => ok(must(await db.from('exercises').select('id, name, pattern, muscle_groups, equipment, level, is_timed, cues').order('pattern').order('name'), 'library'))));

server.registerTool('get_plan_format', {
  title: 'Plan file format',
  description: 'The steady.v1 format that propose_week takes: fields, units and limits. Read it before your first proposal.',
  inputSchema: {},
  annotations: readOnly,
}, safe(async () => ok(readFileSync(new URL('../../../docs/IMPORT_FORMAT.md', import.meta.url), 'utf8'))));

server.registerTool('add_coach_note', {
  title: 'Add a Coach Note',
  description: 'Feedback on one workout (or the week), shown in the Coach tab and on the workout. Optional suggestion: plain text, shown as "not in your plan". This never changes the plan.',
  inputSchema: {
    session_id: z.string().uuid().optional().describe('The workout this is about (session_id from get_overview or get_workouts). Leave out for a note about the week.'),
    about_date: DATE.optional().describe('Needed only without session_id.'),
    feedback: z.string().min(1).max(4000),
    suggestion: z.string().max(2000).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
}, safe(async ({ session_id, about_date, feedback, suggestion }: { session_id?: string; about_date?: string; feedback: string; suggestion?: string }) => {
  let session: any = null;
  if (session_id) {
    session = must(await db.from('planned_sessions').select('id, date, type, workout_logs(id, started_at)').eq('id', session_id).eq('athlete_id', athleteId).maybeSingle(), 'workout');
    if (!session) return fail('No such workout for this athlete.');
  } else if (!about_date) {
    return fail('Give session_id, or about_date for a note about the week.');
  }
  const log = [...(session?.workout_logs ?? [])].sort((a: any, b: any) => b.started_at.localeCompare(a.started_at))[0];
  const row = must(await db.from('coach_notes').insert({
    athlete_id: athleteId,
    external_id: `coach-${randomUUID()}`,
    source: 'coach',
    about_date: session?.date ?? about_date,
    about_type: session?.type ?? null,
    planned_session_id: session?.id ?? null,
    workout_log_id: log?.id ?? null,
    language: HEBREW.test(feedback) ? 'he' : 'en',
    feedback,
    suggestion_text: suggestion?.trim() || null,
    suggestion_status: suggestion?.trim() ? 'proposed' : null,
  }).select('id').single(), 'save note');
  return ok({ saved: true, note_id: (row as any).id, shown_in: 'Coach tab and on the workout' });
}));

server.registerTool('propose_week', {
  title: 'Propose a week',
  description: 'Propose a plan for one week (Monday start) as a steady.v1 file (see get_plan_format; put coaching text in add_coach_note, not in the file). ' +
    'Steady checks it now and tells you any problems. It is NOT applied: the owner sees it in Plan, with what is new or changed, review flags for big jumps, ' +
    'and protection for logged sessions and their own edits, and confirms. A newer proposal for the same week replaces an older one still waiting.',
  inputSchema: { file: z.string().max(200_000).describe('The steady.v1 JSON, as text.') },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
}, safe(async ({ file }: { file: string }) => {
  const parsed = parseImportFile(file);
  if (!parsed.ok) return fail('The file has problems; nothing was saved.', parsed.errors);
  const f = parsed.file;
  if (!f.week) return fail('A proposal needs a week. For feedback only, use add_coach_note.');
  if (f.notes.length) return fail('Put notes in add_coach_note, not in the proposal file.');
  if (f.week.start < addDays(today(), -6)) return fail('That week is over; propose this week or a later one.');

  must(await db.from('plan_imports').update({ status: 'discarded' }).eq('athlete_id', athleteId).eq('proposal', true)
    .eq('status', 'previewed').eq('week_start', f.week.start), 'replace older proposal');
  const row = must(await db.from('plan_imports').insert({
    athlete_id: athleteId,
    file_hash: createHash('sha256').update(file).digest('hex'),
    source: f.source,
    generated_at: f.generatedAt,
    week_start: f.week.start,
    raw: JSON.parse(file),
    proposal: true,
  }).select('id').single(), 'save proposal');
  return ok({
    saved: true,
    proposal_id: (row as any).id,
    week_start: f.week.start,
    sessions: f.week.sessions.length,
    warnings: parsed.warnings,
    next: 'The owner reviews and confirms it in Steady: Plan > "Review Claude\'s plan". Tell them it is waiting.',
  });
}));

await server.connect(new StdioServerTransport());
