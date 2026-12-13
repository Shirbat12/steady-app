-- Multi-sport training (owner decision 2026-12-13, see docs/BRIEF.md section 2).
-- Sessions get a type: strength (exercises), run (run details), pilates and yoga (scheduled
-- and counted only). Settings hold the athlete's weekly range per type, session length per
-- type, goal race and running level. Rules live in packages/core (checkPlan).

-- Planned sessions: type and run details. Written only by the coach tools (service role);
-- the athlete can still only update status (0002).
alter table public.planned_sessions
  add column type text not null default 'strength'
    constraint planned_sessions_type_check check (type in ('strength', 'run', 'pilates', 'yoga')),
  add column run_type text
    constraint planned_sessions_run_type_check check (run_type in ('easy', 'recovery', 'long', 'tempo', 'intervals', 'race')),
  add column distance_km numeric(5,2) constraint planned_sessions_distance_check check (distance_km > 0),
  add column target_effort text,          -- e.g. 'RPE 3-4, conversational' or '5:40-6:00 /km'
  add column structure text,              -- e.g. '10 min easy, 6 x 800 m @ 5k pace with 2 min jog, 10 min easy'
  add column intensity text
    constraint planned_sessions_intensity_check check (intensity in ('easy', 'moderate', 'hard')),
  add constraint planned_sessions_run_fields check (
    (type = 'run' and run_type is not null and distance_km is not null)
    or (type <> 'run' and run_type is null and distance_km is null)
  );

-- Settings: everything here is an onboarding answer, so the athlete edits it in Settings.
alter table public.settings
  add column weekly_targets jsonb not null default '{}'::jsonb
    constraint settings_weekly_targets_is_object check (jsonb_typeof(weekly_targets) = 'object'),
  add column session_minutes_by_type jsonb not null default '{}'::jsonb
    constraint settings_session_minutes_by_type_is_object check (jsonb_typeof(session_minutes_by_type) = 'object'),
  add column race_name text,
  add column race_date date,
  add column race_distance_km numeric(5,2) constraint settings_race_distance_check check (race_distance_km > 0),
  add column race_goal_time text,          -- free text, e.g. '1:59:00'
  add column running_weekly_km numeric(5,1) constraint settings_running_weekly_km_check check (running_weekly_km >= 0),
  add column running_longest_km numeric(5,1) constraint settings_running_longest_km_check check (running_longest_km >= 0),
  add column running_recent_race text;     -- free text, e.g. '10k in 55:00'

grant update (weekly_targets, session_minutes_by_type, race_name, race_date, race_distance_km,
              race_goal_time, running_weekly_km, running_longest_km, running_recent_race)
  on public.settings to authenticated;

-- Garmin: distance drives the running volume rules (null when the activity has none).
alter table public.garmin_activities add column distance_m numeric;
