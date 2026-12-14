-- 0009: one-tap "I ran" (owner decision 2026-12-14). A run the owner adds (source 'manual') may
-- be saved without distance or kind; Garmin or the owner fills them in later. Planned runs from
-- the coach or an import still need both.

alter table public.planned_sessions drop constraint planned_sessions_run_fields;
alter table public.planned_sessions add constraint planned_sessions_run_fields check (
  (type = 'run' and ((run_type is not null and distance_km is not null) or source = 'manual'))
  or (type <> 'run' and run_type is null and distance_km is null)
);
