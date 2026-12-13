import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  calculateDailyTargets,
  checkNutritionTargets,
  checkPlan,
  safeReply,
  type ActivityLevel,
  type Goal,
  type RedFlagCategory,
  type WeekPlan,
} from '@steady/core';
import { athleteId, db, isoDate, must } from '../db.js';
import { ageFrom, assertCoachActive, buildPlanContext, loadAthlete, loadWeekPlan, recordChange } from '../context.js';
import { fail, ok, safe } from './util.js';

const why = z.string().min(5).max(160).describe('One-line reason shown to the athlete as "Why this changed".');
const science = z
  .string()
  .min(20)
  .max(1200)
  .describe('Plain-language science behind the change (the athlete asked for this on every change). 2-5 sentences, no jargon without a definition.');

const exerciseInput = z.object({
  exercise_id: z.string().describe('Must exist in get_exercise_library.'),
  sets: z.number().int().min(1).max(10),
  rep_min: z.number().int().min(1).max(50),
  rep_max: z.number().int().min(1).max(50),
  load_kg: z.number().min(0).max(500).nullable().optional().describe('Use suggest_progression. Omit for bodyweight or timed work.'),
  rest_s: z.number().int().min(15).max(600).default(90),
  in_short_version: z.boolean().default(true).describe('Kept in the "short on time" version of the session.'),
  notes: z.string().max(200).optional(),
});

const runFields = {
  run_type: z.enum(['easy', 'recovery', 'long', 'tempo', 'intervals', 'race']).optional().describe('Runs only. tempo, intervals and race count as hard runs.'),
  distance_km: z.number().positive().max(100).optional().describe('Runs only, required: total distance incl. warm-up and cool-down.'),
  target_effort: z.string().max(120).optional().describe('Runs: effort or pace, e.g. "RPE 3-4, conversational" or "5:40-6:00 /km".'),
  structure: z.string().max(300).optional().describe('Runs: workout structure, e.g. "10 min easy, 6 x 800 m @ 5k pace w/ 2 min jog, 10 min easy".'),
  intensity: z.enum(['easy', 'moderate', 'hard']).optional().describe('Pilates and yoga (optional for others).'),
};

const sessionInput = z.object({
  date: z.string().describe('YYYY-MM-DD, inside the week.'),
  type: z.enum(['strength', 'run', 'pilates', 'yoga']).default('strength').describe('strength = exercises; run = run_type + distance_km; pilates/yoga = scheduled class or own routine (no exercises).'),
  planned_start: z.string().regex(/^\d{2}:\d{2}$/).optional().describe('HH:MM, only if the athlete gave a time. Training time usually varies.'),
  title: z.string().min(3).max(60),
  purpose: z.string().min(5).max(140).describe('One line: what this session is for.'),
  duration_min: z.number().int().min(10).max(240),
  short_version_min: z.number().int().min(10).max(90).optional(),
  why: z.string().max(160).optional(),
  science: z.string().max(1200).optional(),
  exercises: z.array(exerciseInput).max(12).default([]).describe('Strength sessions only (at least one). Leave empty for run, pilates and yoga.'),
  ...runFields,
});

type SessionInput = z.infer<typeof sessionInput>;

async function muscleMap(ids: string[]): Promise<Record<string, string[]>> {
  const rows = must(await db.from('exercises').select('id, muscle_groups').in('id', ids), 'exercises') as any[];
  return Object.fromEntries(rows.map((r) => [r.id, r.muscle_groups]));
}

function toWeekPlan(weekStart: string, isDeload: boolean, sessions: SessionInput[], muscles: Record<string, string[]>): WeekPlan {
  return {
    weekStart,
    isDeload,
    sessions: sessions.map((s) => ({
      date: s.date,
      type: s.type,
      title: s.title,
      durationMin: s.duration_min,
      // A run without type or distance becomes run: null so the core reports BAD_SESSION.
      run:
        s.type === 'run'
          ? s.run_type && s.distance_km
            ? { runType: s.run_type, distanceKm: s.distance_km }
            : null
          : s.run_type || s.distance_km
            ? { runType: s.run_type ?? 'easy', distanceKm: s.distance_km ?? 0 }
            : null,
      intensity: s.intensity ?? null,
      exercises: s.exercises.map((e) => ({
        exerciseId: e.exercise_id,
        muscleGroups: muscles[e.exercise_id] ?? [],
        sets: e.sets,
        repMin: e.rep_min,
        repMax: e.rep_max,
        loadKg: e.load_kg ?? null,
      })),
    })),
  };
}

async function insertSessions(planId: string, sessions: SessionInput[]) {
  for (const [i, s] of sessions.entries()) {
    const row = must(
      await db
        .from('planned_sessions')
        .insert({
          plan_id: planId,
          athlete_id: athleteId,
          date: s.date,
          type: s.type,
          planned_start: s.planned_start ?? null,
          title: s.title,
          purpose: s.purpose,
          duration_min: s.duration_min,
          short_version_min: s.short_version_min ?? null,
          run_type: s.type === 'run' ? s.run_type ?? null : null,
          distance_km: s.type === 'run' ? s.distance_km ?? null : null,
          target_effort: s.target_effort ?? null,
          structure: s.structure ?? null,
          intensity: s.intensity ?? null,
          why: s.why ?? null,
          science: s.science ?? null,
          position: i,
        })
        .select('id')
        .single(),
      'planned_sessions',
    ) as any;
    await insertExercises(row.id, s.exercises);
  }
}

async function insertExercises(sessionId: string, exercises: SessionInput['exercises']) {
  if (exercises.length === 0) return;
  must(
    await db.from('planned_exercises').insert(
      exercises.map((e, j) => ({
        session_id: sessionId,
        exercise_id: e.exercise_id,
        position: j,
        sets: e.sets,
        rep_min: e.rep_min,
        rep_max: e.rep_max,
        load_kg: e.load_kg ?? null,
        rest_s: e.rest_s,
        in_short_version: e.in_short_version,
        notes: e.notes ?? null,
      })),
    ),
    'planned_exercises',
  );
}

export function registerWriteTools(server: McpServer) {
  server.registerTool(
    'draft_week',
    {
      title: 'Draft a week plan',
      description:
        'Create a DRAFT plan for one week: strength sessions (library exercises only), runs (run_type + distance_km, plus target_effort and structure), pilates and yoga (scheduled only, no exercises). Up to 2 sessions a day. The guardrails run immediately and the result is returned. Fix every violation (re-draft) before calling publish_week. Malformed sessions (BAD_SESSION) are refused without saving. Drafts are invisible to the athlete.',
      inputSchema: {
        week_start: z.string().describe('YYYY-MM-DD (Monday).'),
        is_deload: z.boolean().default(false),
        summary: z.string().min(10).max(300).describe('Shown at the top of the week in the app.'),
        why,
        science,
        sessions: z.array(sessionInput).min(1).max(14),
      },
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    safe(async (args) => {
      await assertCoachActive();
      const ids = [...new Set(args.sessions.flatMap((s) => s.exercises.map((e) => e.exercise_id)))];
      const muscles = ids.length ? await muscleMap(ids) : {};
      const unknown = ids.filter((id) => !muscles[id]);
      if (unknown.length) return fail(`Unknown exercise ids: ${unknown.join(', ')}. Use get_exercise_library.`);

      const week = toWeekPlan(args.week_start, args.is_deload, args.sessions, muscles);
      const check = checkPlan(week, await buildPlanContext(args.week_start));
      if (check.violations.some((v) => v.code === 'BAD_SESSION')) {
        return fail('Draft not saved: some sessions are malformed. Fix them and draft again.', check);
      }

      const plan = must(
        await db
          .from('plans')
          .insert({
            athlete_id: athleteId,
            week_start: args.week_start,
            status: 'draft',
            is_deload: args.is_deload,
            summary: args.summary,
            why: args.why,
            science: args.science,
            check_result: check,
          })
          .select('id')
          .single(),
        'plans',
      ) as any;
      await insertSessions(plan.id, args.sessions);
      await recordChange({ tool: 'draft_week', entity: 'plans', entityId: plan.id, action: 'create', after: args, why: args.why, science: args.science });

      return ok({
        plan_id: plan.id,
        status: 'draft',
        guardrails: check,
        next: check.ok ? 'Call publish_week with this plan_id.' : 'Fix the violations and draft again. This draft will not publish.',
      });
    }),
  );

  server.registerTool(
    'check_plan',
    {
      title: 'Check a plan',
      description: 'Re-run all guardrails on a stored plan (data may have changed since drafting, e.g. a new pain flag).',
      inputSchema: { plan_id: z.string().uuid() },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    safe(async ({ plan_id }) => {
      const { plan, week } = await loadWeekPlan(plan_id);
      const check = checkPlan(week, await buildPlanContext(plan.week_start));
      must(await db.from('plans').update({ check_result: check }).eq('id', plan_id).eq('athlete_id', athleteId), 'plans');
      return ok(check);
    }),
  );

  server.registerTool(
    'publish_week',
    {
      title: 'Publish a week plan',
      description:
        'Publish a draft so it appears in the athlete\'s app immediately (no owner approval). Guardrails run again; publishing is refused on any violation. Supersedes any previously published plan for the same week. Afterwards send a short weekly_recap message.',
      inputSchema: { plan_id: z.string().uuid() },
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    safe(async ({ plan_id }) => {
      await assertCoachActive();
      const { plan, week } = await loadWeekPlan(plan_id);
      if (plan.status === 'published') return ok({ plan_id, status: 'published', note: 'Already published.' });
      const check = checkPlan(week, await buildPlanContext(plan.week_start));
      if (!check.ok) {
        await db.from('plans').update({ check_result: check }).eq('id', plan_id);
        return fail('Publishing refused by guardrails.', check);
      }
      const previous = await db
        .from('plans')
        .select('id')
        .eq('athlete_id', athleteId)
        .eq('week_start', plan.week_start)
        .eq('status', 'published')
        .maybeSingle();
      if (previous.data) {
        must(await db.from('plans').update({ status: 'superseded' }).eq('id', previous.data.id), 'supersede');
      }
      must(
        await db
          .from('plans')
          .update({ status: 'published', published_at: new Date().toISOString(), check_result: check })
          .eq('id', plan_id),
        'publish',
      );
      await recordChange({
        tool: 'publish_week',
        entity: 'plans',
        entityId: plan_id,
        action: 'publish',
        before: previous.data ? { superseded_plan_id: previous.data.id } : null,
        after: { plan_id },
        why: plan.why ?? 'Weekly plan published',
        science: plan.science,
      });
      await db.from('coach_state').update({ last_weekly_plan: plan.week_start }).eq('athlete_id', athleteId);
      return ok({ plan_id, status: 'published', warnings: check.warnings });
    }),
  );

  server.registerTool(
    'update_session',
    {
      title: 'Update a planned session',
      description:
        'Change one upcoming session (date, title, purpose, duration, start time, run details, intensity, or replace a strength session\'s exercises). The session type cannot change: draft a new week for that. Applies live to the app. The whole week is re-checked against guardrails first; past or completed sessions cannot be changed.',
      inputSchema: {
        session_id: z.string().uuid(),
        why,
        science,
        date: z.string().optional(),
        planned_start: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
        title: z.string().min(3).max(60).optional(),
        purpose: z.string().min(5).max(140).optional(),
        duration_min: z.number().int().min(10).max(240).optional(),
        exercises: z.array(exerciseInput).min(1).max(12).optional().describe('Strength only. Full replacement list, in order.'),
        ...runFields,
      },
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    safe(async (args) => {
      await assertCoachActive();
      const session = must(
        await db.from('planned_sessions').select('*, planned_exercises(*)').eq('id', args.session_id).eq('athlete_id', athleteId).single(),
        'planned_session',
      ) as any;
      if (session.status !== 'planned' || session.date < isoDate(new Date())) {
        return fail('Only upcoming sessions with status "planned" can be changed.');
      }
      const { plan, week } = await loadWeekPlan(session.plan_id);

      let muscles: Record<string, string[]> = {};
      if (args.exercises) {
        const ids = [...new Set(args.exercises.map((e) => e.exercise_id))];
        muscles = await muscleMap(ids);
        const unknown = ids.filter((id) => !muscles[id]);
        if (unknown.length) return fail(`Unknown exercise ids: ${unknown.join(', ')}.`);
      }

      // Apply the change in memory and re-check the whole week.
      const target = week.sessions.find((s) => s.id === args.session_id);
      if (!target) return fail('Session not found in its plan.');
      target.date = args.date ?? target.date;
      target.title = args.title ?? target.title;
      target.durationMin = args.duration_min ?? target.durationMin;
      target.intensity = args.intensity ?? target.intensity;
      if (session.type === 'run' && (args.run_type || args.distance_km)) {
        target.run = { runType: args.run_type ?? target.run!.runType, distanceKm: args.distance_km ?? target.run!.distanceKm };
      } else if (session.type !== 'run' && (args.run_type || args.distance_km)) {
        return fail(`Only runs have run details; this is a ${session.type} session.`);
      }
      if (args.exercises) {
        target.exercises = args.exercises.map((e) => ({
          exerciseId: e.exercise_id,
          muscleGroups: muscles[e.exercise_id] ?? [],
          sets: e.sets,
          repMin: e.rep_min,
          repMax: e.rep_max,
          loadKg: e.load_kg ?? null,
        }));
      }
      const check = checkPlan(week, await buildPlanContext(plan.week_start));
      if (!check.ok) return fail('Change refused by guardrails.', check);

      const patch: Record<string, unknown> = { why: args.why, science: args.science };
      if (args.date) patch.date = args.date;
      if (args.planned_start !== undefined) patch.planned_start = args.planned_start;
      if (args.title) patch.title = args.title;
      if (args.purpose) patch.purpose = args.purpose;
      if (args.duration_min) patch.duration_min = args.duration_min;
      if (args.run_type) patch.run_type = args.run_type;
      if (args.distance_km) patch.distance_km = args.distance_km;
      if (args.target_effort !== undefined) patch.target_effort = args.target_effort;
      if (args.structure !== undefined) patch.structure = args.structure;
      if (args.intensity) patch.intensity = args.intensity;
      must(await db.from('planned_sessions').update(patch).eq('id', args.session_id), 'update session');
      if (args.exercises) {
        must(await db.from('planned_exercises').delete().eq('session_id', args.session_id), 'clear exercises');
        await insertExercises(args.session_id, args.exercises);
      }
      await recordChange({
        tool: 'update_session',
        entity: 'planned_sessions',
        entityId: args.session_id,
        action: 'update',
        before: session,
        after: args,
        why: args.why,
        science: args.science,
      });
      return ok({ session_id: args.session_id, updated: true, warnings: check.warnings });
    }),
  );

  server.registerTool(
    'set_nutrition_targets',
    {
      title: 'Set nutrition targets',
      description:
        'Save daily calorie and macro targets (the app splits them per meal automatically). Start from calculate_nutrition_targets. Guardrails refuse: below the calorie floor, fat under 20%, and anything outside the owner limits (change per step, protein g/kg; see get_athlete_overview.guardrail_limits).',
      inputSchema: {
        kcal: z.number().int().min(800).max(6000),
        protein_g: z.number().int().min(30).max(400),
        carbs_g: z.number().int().min(0).max(900),
        fat_g: z.number().int().min(10).max(300),
        why,
        science,
      },
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    safe(async (args) => {
      await assertCoachActive();
      const { profile, limits } = await loadAthlete();
      const age = ageFrom(profile.birth_date);
      if (!profile.sex || !age || !profile.height_cm || !profile.weight_kg) return fail('Profile incomplete.');
      const calc = calculateDailyTargets({
        stats: { sex: profile.sex, ageYears: age, heightCm: Number(profile.height_cm), weightKg: Number(profile.weight_kg) },
        activity: profile.activity_level as ActivityLevel,
        goal: (profile.goal ?? 'strength') as Goal,
      });
      const previous = (await db.from('nutrition_targets').select('*').eq('athlete_id', athleteId).eq('active', true).maybeSingle()).data;
      const proposed = { kcal: args.kcal, proteinG: args.protein_g, carbsG: args.carbs_g, fatG: args.fat_g };
      const check = checkNutritionTargets(proposed, {
        sex: profile.sex,
        weightKg: Number(profile.weight_kg),
        bmr: calc.bmr,
        previousKcal: previous?.kcal ?? null,
        limits: limits.nutrition,
      });
      if (!check.ok) return fail('Targets refused by guardrails.', check);

      if (previous) must(await db.from('nutrition_targets').update({ active: false }).eq('id', previous.id), 'deactivate');
      const row = must(
        await db
          .from('nutrition_targets')
          .insert({
            athlete_id: athleteId,
            effective_from: isoDate(new Date()),
            kcal: args.kcal,
            protein_g: args.protein_g,
            carbs_g: args.carbs_g,
            fat_g: args.fat_g,
            bmr: calc.bmr,
            burn_kcal: calc.burnKcal,
            burn_source: calc.burnSource,
            explanation: calc.explanation,
            why: args.why,
            science: args.science,
            active: true,
          })
          .select('id')
          .single(),
        'nutrition_targets',
      ) as any;
      await recordChange({
        tool: 'set_nutrition_targets',
        entity: 'nutrition_targets',
        entityId: row.id,
        action: 'create',
        before: previous,
        after: args,
        why: args.why,
        science: args.science,
      });
      return ok({ id: row.id, saved: true, warnings: check.warnings });
    }),
  );

  server.registerTool(
    'send_message',
    {
      title: 'Message the athlete',
      description:
        'Send a message to the athlete\'s Coach chat (also triggers a push notification). Keep it short: lead with the point, then the science if relevant. Kinds: post_workout, weekly_recap, monthly_report, nudge, explanation, checkin_reply, chat. While the coach is paused only kind "chat" is allowed (reply kindly; the owner will review).',
      inputSchema: {
        kind: z.enum(['chat', 'post_workout', 'weekly_recap', 'monthly_report', 'nudge', 'explanation', 'checkin_reply']),
        body: z.string().min(2).max(2000),
        related_workout_id: z.string().uuid().optional(),
      },
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    safe(async (args) => {
      // A paused coach may still chat (kindly, no plan or target talk); everything else waits.
      if (args.kind !== 'chat') await assertCoachActive();
      const row = must(
        await db
          .from('messages')
          .insert({ athlete_id: athleteId, sender: 'coach', kind: args.kind, body: args.body, related_workout_id: args.related_workout_id ?? null })
          .select('id')
          .single(),
        'messages',
      ) as any;
      await recordChange({
        tool: 'send_message',
        entity: 'messages',
        entityId: row.id,
        action: 'create',
        after: args,
        why: `Message sent (${args.kind})`,
      });
      // Push delivery is handled by a database webhook on messages (phase 5).
      return ok({ message_id: row.id, sent: true });
    }),
  );

  server.registerTool(
    'mark_workout_reviewed',
    {
      title: 'Mark workout reviewed',
      description: 'Mark a logged workout as reviewed after your post-workout reply, so it is not reviewed twice.',
      inputSchema: { workout_log_id: z.string().uuid() },
      annotations: { idempotentHint: true, openWorldHint: false },
    },
    safe(async ({ workout_log_id }) => {
      const before = must(
        await db.from('workout_logs').select('coach_reviewed_at').eq('id', workout_log_id).eq('athlete_id', athleteId).single(),
        'workout_logs',
      ) as any;
      const reviewedAt = new Date().toISOString();
      must(
        await db.from('workout_logs').update({ coach_reviewed_at: reviewedAt }).eq('id', workout_log_id).eq('athlete_id', athleteId),
        'workout_logs',
      );
      await recordChange({
        tool: 'mark_workout_reviewed',
        entity: 'workout_logs',
        entityId: workout_log_id,
        action: 'update',
        before,
        after: { coach_reviewed_at: reviewedAt },
        why: 'Post-workout review done',
      });
      return ok({ workout_log_id, reviewed: true });
    }),
  );

  server.registerTool(
    'flag_concern',
    {
      title: 'Flag a concern (red flag)',
      description:
        'Use immediately for chest pain, fainting or dizziness, sharp or acute joint pain, swelling, pregnancy, or self-harm. Records the concern, opens a health flag, pauses the coach (blocking all plan and nutrition changes) and sends a fixed safety reply. Only the owner can resume the coach.',
      inputSchema: {
        category: z.enum(['cardiac', 'neuro', 'injury', 'pregnancy', 'mental_health', 'other']),
        description: z.string().min(5).max(500),
        source_text: z.string().max(2000).optional(),
        pause_coach: z.boolean().default(true),
        send_safety_reply: z.boolean().default(true),
      },
      annotations: { destructiveHint: false, openWorldHint: false },
    },
    safe(async (args) => {
      const concern = must(
        await db
          .from('concerns')
          .insert({ athlete_id: athleteId, category: args.category, source_text: args.source_text ?? args.description, raised_by: 'coach' })
          .select('id')
          .single(),
        'concerns',
      ) as any;
      must(await db.from('health_flags').insert({ athlete_id: athleteId, source: 'red_flag', description: args.description }), 'health_flags');
      if (args.pause_coach) {
        must(
          await db.from('coach_state').update({ paused: true, paused_reason: `${args.category}: ${args.description}` }).eq('athlete_id', athleteId),
          'coach_state',
        );
      }
      if (args.send_safety_reply && args.category !== 'other') {
        await db.from('messages').insert({
          athlete_id: athleteId,
          sender: 'coach',
          kind: 'safety',
          body: safeReply([args.category as RedFlagCategory]),
        });
      }
      await recordChange({
        tool: 'flag_concern',
        entity: 'concerns',
        entityId: concern.id,
        action: 'create',
        after: args,
        why: `Safety concern raised: ${args.category}`,
      });
      return ok({ concern_id: concern.id, coach_paused: args.pause_coach, next: 'Stop. Do not change plans or targets. The owner will review in the console.' });
    }),
  );

  server.registerTool(
    'request_checkin',
    {
      title: 'Request weekly check-in',
      description: 'Open the weekly check-in form for the athlete (pinned at the top of the Coach tab) and send a short nudge.',
      inputSchema: { week_start: z.string().describe('YYYY-MM-DD'), note: z.string().max(200).optional() },
      annotations: { idempotentHint: true, openWorldHint: false },
    },
    safe(async ({ week_start, note }) => {
      await assertCoachActive();
      must(
        await db.from('checkins').upsert({ athlete_id: athleteId, week_start }, { onConflict: 'athlete_id,week_start', ignoreDuplicates: true }),
        'checkins',
      );
      const body = note ?? 'Your weekly check-in is ready. Two minutes: sleep, energy, soreness, stress and one win.';
      must(await db.from('messages').insert({ athlete_id: athleteId, sender: 'coach', kind: 'nudge', body }), 'messages');
      await recordChange({
        tool: 'request_checkin',
        entity: 'checkins',
        entityId: week_start,
        action: 'create',
        after: { week_start, note: body },
        why: `Weekly check-in opened for ${week_start}`,
      });
      return ok({ week_start, opened: true });
    }),
  );
}
