import { addDays, athleteId, db, mondayOf, must, today } from './db.js';

/** Sessions with what was planned and what was done, compact enough to read in one go. */
export async function workouts(from: string, to: string) {
  const rows = must(
    await db.from('planned_sessions')
      .select(`id, external_id, date, type, title, status, source, duration_min, run_type, distance_km, target_effort, structure, intensity, notes, edited_at,
        plans!inner(status),
        planned_exercises(name, exercise_id, position, sets, rep_min, rep_max, duration_s, load_kg),
        workout_logs(started_at, ended_at, distance_km, duration_min, avg_hr, rpe, overall_feel, notes, source,
          set_logs(exercise_name, exercise_id, set_number, load_kg, reps, duration_s, effort, is_warmup, logged_at))`)
      .eq('athlete_id', athleteId).eq('plans.status', 'published').gte('date', from).lte('date', to)
      .order('date').order('position'),
    'workouts',
  ) as any[];

  return rows.map((s) => {
    const log = [...(s.workout_logs ?? [])].sort((a, b) => b.started_at.localeCompare(a.started_at))[0];
    const sets = [...(log?.set_logs ?? [])].filter((x) => !x.is_warmup).sort((a, b) => a.logged_at.localeCompare(b.logged_at));
    const byExercise: Record<string, string[]> = {};
    for (const x of sets) {
      const name = x.exercise_name ?? x.exercise_id ?? 'Exercise';
      (byExercise[name] ??= []).push(
        `${x.load_kg != null ? `${Number(x.load_kg)} kg × ` : ''}${x.reps ?? `${x.duration_s} s`}${x.effort ? ` (${x.effort})` : ''}`,
      );
    }
    return {
      session_id: s.id,
      date: s.date,
      type: s.type,
      title: s.title,
      status: s.status,
      added_by: s.source === 'manual' ? 'owner (not planned)' : s.source,
      planned: s.source === 'manual' ? null : {
        duration_min: s.duration_min,
        run: s.run_type ? { kind: s.run_type, distance_km: Number(s.distance_km), target: s.target_effort, structure: s.structure } : null,
        exercises: [...(s.planned_exercises ?? [])].sort((a, b) => a.position - b.position)
          .map((e) => ({ name: e.name, sets: e.sets, reps: e.rep_min != null ? `${e.rep_min}-${e.rep_max}` : null, duration_s: e.duration_s, load_kg: e.load_kg == null ? null : Number(e.load_kg) })),
        notes: s.notes,
        edited_by_owner: !!s.edited_at,
      },
      done: log ? {
        finished: !!log.ended_at,
        distance_km: log.distance_km == null ? null : Number(log.distance_km),
        duration_min: log.duration_min,
        avg_hr: log.avg_hr,
        effort_rpe: log.rpe,
        felt: log.overall_feel,
        notes: log.notes,
        from: log.source,
        sets: byExercise,
      } : null,
    };
  });
}

export async function overview() {
  const t = today();
  const week = mondayOf(t);
  const [profile, settings, injuries, notes, proposals, thisWeek, recent, nextWeek] = await Promise.all([
    db.from('profiles').select('display_name, sex, birth_date, height_cm, weight_kg, goal, experience').eq('athlete_id', athleteId).maybeSingle(),
    db.from('settings').select('days_per_week, session_minutes, preferred_days, training_time, training_location, equipment, weekly_targets, race_name, race_date, race_distance_km, race_goal_time, running_weekly_km, running_longest_km, running_recent_race').eq('athlete_id', athleteId).maybeSingle(),
    db.from('injuries').select('body_area, notes, excluded_exercise_ids').eq('athlete_id', athleteId).eq('active', true),
    db.from('coach_notes').select('about_date, source, language, feedback, suggestion_text, suggestion_status, created_at').eq('athlete_id', athleteId).order('created_at', { ascending: false }).limit(8),
    db.from('plan_imports').select('id, week_start, created_at').eq('athlete_id', athleteId).eq('proposal', true).eq('status', 'previewed'),
    workouts(week, addDays(week, 6)),
    workouts(addDays(t, -21), addDays(week, -1)),
    workouts(addDays(week, 7), addDays(week, 13)),
  ]);
  return {
    today: t,
    this_week_starts: week,
    athlete: must(profile, 'profile'),
    settings: must(settings, 'settings'),
    active_injuries: must(injuries, 'injuries'),
    this_week: thisWeek,
    next_week: nextWeek,
    last_3_weeks_before_this_one: recent,
    recent_coach_notes: must(notes, 'notes'),
    proposals_waiting_for_owner: must(proposals, 'proposals'),
  };
}
