import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  bmi,
  calculateDailyTargets,
  detectRedFlags,
  nextLoad,
  splitIntoMeals,
  DEFAULT_MEAL_LABELS,
  type ActivityLevel,
  type Goal,
} from '@steady/core';
import { addDays, athleteId, db, isoDate, must } from '../db.js';
import { ageFrom, loadAthlete } from '../context.js';
import { ok, fail, safe } from './util.js';

const dateRange = {
  from: z.string().describe('Start date, YYYY-MM-DD (inclusive).'),
  to: z.string().describe('End date, YYYY-MM-DD (inclusive).'),
};

const readOnly = { readOnlyHint: true, openWorldHint: false } as const;

export function registerReadTools(server: McpServer) {
  server.registerTool(
    'get_athlete_overview',
    {
      title: 'Athlete overview',
      description:
        'Start every session with this. Returns profile, settings (meals per day, training time, days per week, session length, coach persona), coach state (paused?), open health flags, active injuries, active nutrition targets, the current published week summary, and the guardrail limits in force (set by the owner; you cannot change them).',
      inputSchema: {},
      annotations: readOnly,
    },
    safe(async () => {
      const a = await loadAthlete();
      const today = isoDate(new Date());
      const [targets, plan] = await Promise.all([
        db.from('nutrition_targets').select('*').eq('athlete_id', athleteId).eq('active', true).maybeSingle(),
        db
          .from('plans')
          .select('id, week_start, is_deload, summary')
          .eq('athlete_id', athleteId)
          .eq('status', 'published')
          .lte('week_start', today)
          .order('week_start', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      return ok({
        today,
        profile: {
          ...a.profile,
          age: ageFrom(a.profile.birth_date),
          bmi_info_only:
            a.profile.height_cm && a.profile.weight_kg
              ? bmi({ heightCm: Number(a.profile.height_cm), weightKg: Number(a.profile.weight_kg) })
              : null,
        },
        settings: a.settings,
        coach_state: a.state,
        open_health_flags: a.openFlags,
        active_injuries: a.injuries,
        nutrition_targets: targets.data,
        current_plan: plan.data,
        guardrail_limits: {
          in_force: a.effective,
          ignored_owner_values: a.limits.problems,
        },
      });
    }),
  );

  server.registerTool(
    'get_training_history',
    {
      title: 'Training history',
      description:
        'Logged workouts with every set (load, reps, effort, pain flags), linked planned session and matched Garmin activity id. Use for post-workout reviews and weekly planning.',
      inputSchema: dateRange,
      annotations: readOnly,
    },
    safe(async ({ from, to }) => {
      const rows = must(
        await db
          .from('workout_logs')
          .select('*, planned_sessions(title, date, duration_min), set_logs(*)')
          .eq('athlete_id', athleteId)
          .gte('started_at', `${from}T00:00:00Z`)
          .lte('started_at', `${to}T23:59:59Z`)
          .order('started_at'),
        'workout_logs',
      );
      return ok(rows);
    }),
  );

  server.registerTool(
    'get_garmin_activities',
    {
      title: 'Garmin activities',
      description: 'Garmin activities synced from the watch: type, start, duration, average/max heart rate, calories, training load.',
      inputSchema: dateRange,
      annotations: readOnly,
    },
    safe(async ({ from, to }) => {
      const rows = must(
        await db
          .from('garmin_activities')
          .select('id, activity_type, start_time, duration_s, avg_hr, max_hr, calories, training_load')
          .eq('athlete_id', athleteId)
          .gte('start_time', `${from}T00:00:00Z`)
          .lte('start_time', `${to}T23:59:59Z`)
          .order('start_time'),
        'garmin_activities',
      );
      return ok(rows);
    }),
  );

  server.registerTool(
    'get_daily_health',
    {
      title: 'Daily health',
      description:
        'Daily Garmin metrics: sleep minutes and score, resting heart rate, HRV, stress, steps, total and active calories. Look for trends (3+ days), not single days.',
      inputSchema: dateRange,
      annotations: readOnly,
    },
    safe(async ({ from, to }) => {
      const rows = must(
        await db
          .from('daily_health')
          .select('date, sleep_minutes, sleep_score, resting_hr, hrv_ms, stress_avg, steps, total_kcal, active_kcal')
          .eq('athlete_id', athleteId)
          .gte('date', from)
          .lte('date', to)
          .order('date'),
        'daily_health',
      );
      return ok(rows);
    }),
  );

  server.registerTool(
    'get_nutrition_log',
    {
      title: 'Nutrition log',
      description:
        'Logged meals per day and per meal slot, with daily totals and the active targets. Days with no logs are listed as unlogged; treat gaps as normal and judge weekly averages.',
      inputSchema: dateRange,
      annotations: readOnly,
    },
    safe(async ({ from, to }) => {
      const [meals, targets, settings] = await Promise.all([
        db.from('meal_logs').select('*').eq('athlete_id', athleteId).gte('date', from).lte('date', to).order('date'),
        db.from('nutrition_targets').select('kcal, protein_g, carbs_g, fat_g').eq('athlete_id', athleteId).eq('active', true).maybeSingle(),
        db.from('settings').select('meals_per_day').eq('athlete_id', athleteId).single(),
      ]);
      const rows = must(meals, 'meal_logs') as any[];
      const byDay: Record<string, { kcal: number; protein_g: number; carbs_g: number; fat_g: number; meals: any[] }> = {};
      for (let d = from; d <= to; d = addDays(d, 1)) byDay[d] = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, meals: [] };
      for (const m of rows) {
        const day = (byDay[m.date] ??= { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, meals: [] });
        day.kcal += m.kcal;
        day.protein_g += Number(m.protein_g);
        day.carbs_g += Number(m.carbs_g);
        day.fat_g += Number(m.fat_g);
        day.meals.push(m);
      }
      const logged = Object.values(byDay).filter((d) => d.meals.length > 0);
      const avg = (k: 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g') =>
        logged.length ? Math.round(logged.reduce((a, d) => a + d[k], 0) / logged.length) : null;
      return ok({
        meals_per_day: settings.data?.meals_per_day ?? 3,
        targets: targets.data,
        days: byDay,
        logged_days: logged.length,
        averages_on_logged_days: { kcal: avg('kcal'), protein_g: avg('protein_g'), carbs_g: avg('carbs_g'), fat_g: avg('fat_g') },
      });
    }),
  );

  server.registerTool(
    'get_checkins',
    {
      title: 'Weekly check-ins',
      description: 'Recent weekly check-ins (sleep quality, energy, soreness, stress 1-5, wins, struggles).',
      inputSchema: { weeks: z.number().int().min(1).max(26).default(4) },
      annotations: readOnly,
    },
    safe(async ({ weeks }) => {
      const rows = must(
        await db.from('checkins').select('*').eq('athlete_id', athleteId).order('week_start', { ascending: false }).limit(weeks),
        'checkins',
      );
      return ok(rows);
    }),
  );

  server.registerTool(
    'get_plan',
    {
      title: 'Week plan',
      description:
        'A week plan with sessions and exercises. Pass week_start for a specific week, or omit for the latest published week. Set include_drafts to see your unpublished drafts.',
      inputSchema: {
        week_start: z.string().optional().describe('YYYY-MM-DD'),
        include_drafts: z.boolean().default(false),
      },
      annotations: readOnly,
    },
    safe(async ({ week_start, include_drafts }) => {
      let q = db
        .from('plans')
        .select('*, planned_sessions(*, planned_exercises(*, exercises(name, muscle_groups)))')
        .eq('athlete_id', athleteId)
        .in('status', include_drafts ? ['draft', 'published'] : ['published'])
        .order('week_start', { ascending: false })
        .order('created_at', { ascending: false });
      if (week_start) q = q.eq('week_start', week_start);
      const rows = must(await q.limit(include_drafts ? 3 : 1), 'plans');
      return ok(rows);
    }),
  );

  server.registerTool(
    'get_exercise_library',
    {
      title: 'Exercise library',
      description:
        'Exercises you are allowed to program (only these ids are valid). Filter by pattern or muscle; by default only exercises the athlete has equipment for are returned.',
      inputSchema: {
        pattern: z.string().optional().describe('squat, hinge, push, pull, lunge, carry, core, cardio, mobility'),
        muscle: z.string().optional(),
        available_only: z.boolean().default(true),
      },
      annotations: readOnly,
    },
    safe(async ({ pattern, muscle, available_only }) => {
      let q = db.from('exercises').select('*').order('pattern');
      if (pattern) q = q.eq('pattern', pattern);
      if (muscle) q = q.contains('muscle_groups', [muscle]);
      let rows = must(await q, 'exercises') as any[];
      if (available_only) {
        const { settings } = await loadAthlete();
        const have = new Set<string>(settings.equipment ?? []);
        if (settings.training_location !== 'gym') {
          rows = rows.filter((e) => (e.equipment ?? []).every((x: string) => have.has(x)));
        }
      }
      return ok(rows);
    }),
  );

  server.registerTool(
    'get_messages',
    {
      title: 'Messages',
      description:
        'Recent chat between coach and athlete. Athlete messages are pre-scanned for red flags (red_flags field). If any appear, call flag_concern before anything else.',
      inputSchema: { limit: z.number().int().min(1).max(100).default(20) },
      annotations: readOnly,
    },
    safe(async ({ limit }) => {
      const rows = must(
        await db.from('messages').select('*').eq('athlete_id', athleteId).order('created_at', { ascending: false }).limit(limit),
        'messages',
      ) as any[];
      return ok(
        rows.reverse().map((m) => (m.sender === 'athlete' ? { ...m, red_flags: detectRedFlags(m.body) } : m)),
      );
    }),
  );

  server.registerTool(
    'get_coach_log',
    {
      title: 'Coach change log',
      description: 'Your recent changes with their reasons, including any the owner undid (undone_at). Learn from undone changes.',
      inputSchema: { limit: z.number().int().min(1).max(100).default(20) },
      annotations: readOnly,
    },
    safe(async ({ limit }) => {
      const rows = must(
        await db
          .from('coach_changes')
          .select('id, tool, entity, action, why, created_at, undone_at')
          .eq('athlete_id', athleteId)
          .order('created_at', { ascending: false })
          .limit(limit),
        'coach_changes',
      );
      return ok(rows);
    }),
  );

  server.registerTool(
    'suggest_progression',
    {
      title: 'Suggest progression',
      description:
        'Deterministic next load for one exercise from its most recent logged working sets (double progression). Always use this instead of guessing loads. Returns action, next load, reason and science text.',
      inputSchema: {
        exercise_id: z.string(),
        rep_min: z.number().int().min(1),
        rep_max: z.number().int().min(1),
      },
      annotations: readOnly,
    },
    safe(async ({ exercise_id, rep_min, rep_max }) => {
      const ex = must(await db.from('exercises').select('increment_kg').eq('id', exercise_id).single(), 'exercise') as any;
      const last = must(
        await db
          .from('set_logs')
          .select('workout_log_id, load_kg, reps, effort, pain_flag, logged_at')
          .eq('athlete_id', athleteId)
          .eq('exercise_id', exercise_id)
          .eq('is_warmup', false)
          .order('logged_at', { ascending: false })
          .limit(12),
        'set_logs',
      ) as any[];
      if (last.length === 0) return ok({ action: 'no_history', message: 'No logged sets yet. Start conservatively (RPE about 6-7).' });
      const wid = last[0].workout_log_id;
      const sets = last
        .filter((s) => s.workout_log_id === wid && s.load_kg != null && s.reps != null)
        .map((s) => ({ reps: s.reps, loadKg: Number(s.load_kg), effort: s.effort, painFlag: s.pain_flag }));
      if (sets.length === 0) return fail('Last session has no loaded sets for this exercise.');
      return ok(nextLoad({ repMin: rep_min, repMax: rep_max, workingSets: sets, incrementKg: Number(ex.increment_kg) || 2.5 }));
    }),
  );

  server.registerTool(
    'calculate_nutrition_targets',
    {
      title: 'Calculate nutrition targets',
      description:
        'Runs the fixed nutrition calculator (Mifflin-St Jeor, Garmin 14-day burn when available, goal adjustment, protein-first macros) and returns daily targets plus per-meal splits for a training day and a rest day. Never compute macros yourself. Saving requires set_nutrition_targets.',
      inputSchema: {
        goal_override: z.enum(['strength', 'fat_loss', 'muscle_gain', 'pain_free', 'habit', 'performance']).optional(),
        protein_g_per_kg: z.number().min(0.5).max(4).optional().describe('Must sit inside the owner protein limits (get_athlete_overview.guardrail_limits).'),
      },
      annotations: readOnly,
    },
    safe(async ({ goal_override, protein_g_per_kg }) => {
      const { profile, settings, effective } = await loadAthlete();
      const { minProteinGPerKg, maxProteinGPerKg } = effective.nutrition;
      if (protein_g_per_kg != null && (protein_g_per_kg < minProteinGPerKg || protein_g_per_kg > maxProteinGPerKg)) {
        return fail(`protein_g_per_kg must be between ${minProteinGPerKg} and ${maxProteinGPerKg} (owner limits).`);
      }
      const age = ageFrom(profile.birth_date);
      if (!profile.sex || !age || !profile.height_cm || !profile.weight_kg) {
        return fail('Profile incomplete: need sex, birth date, height and weight. Ask the athlete to finish onboarding or Settings.');
      }
      const since = addDays(isoDate(new Date()), -14);
      const health = must(
        await db.from('daily_health').select('total_kcal').eq('athlete_id', athleteId).gte('date', since).not('total_kcal', 'is', null),
        'daily_health',
      ) as any[];
      const garminAvg = health.length >= 7 ? health.reduce((a, r) => a + r.total_kcal, 0) / health.length : null;

      const result = calculateDailyTargets({
        stats: { sex: profile.sex, ageYears: age, heightCm: Number(profile.height_cm), weightKg: Number(profile.weight_kg) },
        activity: profile.activity_level as ActivityLevel,
        goal: (goal_override ?? profile.goal ?? 'strength') as Goal,
        garminAvgTotalKcal: garminAvg,
        proteinGPerKg: protein_g_per_kg,
      });
      const n = settings.meals_per_day;
      return ok({
        ...result,
        garmin_days_used: health.length,
        per_meal: {
          labels: DEFAULT_MEAL_LABELS[n] ?? null,
          training_day_time_unknown: splitIntoMeals(result.targets, { mealsPerDay: n, dayType: 'training', postWorkoutSlot: null }),
          rest_day: splitIntoMeals(result.targets, { mealsPerDay: n, dayType: 'rest' }),
          note: 'Training time varies, so the app re-splits each training day around the logged or planned session time.',
        },
      });
    }),
  );
}
