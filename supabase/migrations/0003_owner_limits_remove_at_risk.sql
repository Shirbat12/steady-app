-- Owner decisions 2026-12-13 (see docs/BRIEF.md section 2).
--
-- 1. Guardrail limits become owner-editable: settings.limits holds overrides of the plan and
--    nutrition limits in packages/core (parsed and bounds-checked by parseOwnerLimits).
--    The athlete is the owner in this single-user app, so the app may edit them; the coach
--    tools never write this column.
-- 2. The "nutrition at risk" rule is removed entirely: no flag, no hidden numbers, and no
--    eating-related red-flag category. Revisit before anyone else uses the app.

alter table public.settings
  add column limits jsonb not null default '{}'::jsonb
  constraint settings_limits_is_object check (jsonb_typeof(limits) = 'object');

grant update (limits) on public.settings to authenticated;

alter table public.profiles drop column nutrition_at_risk;
