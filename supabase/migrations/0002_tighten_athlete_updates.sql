-- Tighten what a signed-in athlete (anon key + RLS) can change.
--
-- RLS decides WHICH ROWS a user may touch, not WHICH COLUMNS. 0001 let the athlete
-- update whole rows where the app only needs one or two fields, so the athlete could
-- rewrite coach messages, edit the coach's sessions, clear nutrition_at_risk, or delete
-- their settings row. Column-level grants close that. service_role (MCP server, worker)
-- is not affected.
--
-- Safe default: a column added to these tables later is NOT athlete-editable until it is
-- added to the grant below on purpose.
-- Tested by supabase/tests/athlete_permissions.test.sql.

-- messages: the athlete only marks messages as read. Sending is a separate insert policy.
revoke update on public.messages from anon, authenticated;
grant update (read_at) on public.messages to authenticated;

-- planned_sessions: the athlete only records what happened (done, partial, skipped, moved).
-- Everything else is the coach's plan, changed only through the coach tools and guardrails.
revoke update on public.planned_sessions from anon, authenticated;
grant update (status) on public.planned_sessions to authenticated;

-- profiles: onboarding answers stay editable in Settings. nutrition_at_risk is a safety
-- flag set by flag_concern and cleared only by the owner, so it is not granted.
-- Rows are created by the signup trigger, never by the app.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (display_name, sex, birth_date, height_cm, weight_kg, goal, experience,
              activity_level, updated_at)
  on public.profiles to authenticated;
drop policy own_insert_profiles on public.profiles;

-- settings: every field is editable except the owner key. The row is created by the
-- signup trigger and must never be deleted (the app and coach tools expect it).
revoke insert, update, delete on public.settings from anon, authenticated;
grant update (days_per_week, session_minutes, preferred_days, training_time, meals_per_day,
              meal_hours, training_location, equipment, dietary_tags, units, reminder_times,
              quiet_hours, coach_name, coach_personality, missed_session_style,
              explain_science, updated_at)
  on public.settings to authenticated;
drop policy own_all_settings on public.settings;
create policy own_read_settings on public.settings
  for select using (athlete_id = auth.uid());
create policy own_update_settings on public.settings
  for update using (athlete_id = auth.uid()) with check (athlete_id = auth.uid());
