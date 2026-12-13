# Status (updated 2026-12-13)

**Direction (owner, 2026-12-13):** Steady is a personal training journal. The coach is **Instinct** (a separate app); Steady imports its plan and Coach Notes files with a preview, shows the plan, and records what was done and how it felt. The old AI-coach server (`apps/mcp`) and `coach/SKILL.md` were set aside (git history, commit `1e52399`).

| Part | State | Notes |
| --- | --- | --- |
| `docs/IMPORT_FORMAT.md` | **Agreed format `steady.v1`** | Week plan and/or Coach Notes; examples in `docs/examples/` (dummy week, Hebrew note with a suggested run) |
| `packages/core` | **Done, tested** (67 tests) | Import: `parseImportFile` (units, dates, duplicates, shapes, pace sanity), `previewWeek` (added/changed/removed with field changes, protection of done/hand-edited/past sessions, review flags for big jumps using the owner's limits, same/older file notices), `resolveWeekImport`, `previewNotes`. Also nutrition, per-meal split, progression, limits, Garmin matching. The old coach guardrails (`checkPlan`) are no longer used by any app |
| `supabase/migrations/0001`-`0004` | **Applied locally** | Schema, RLS, owner limits, multi-sport sessions |
| `supabase/migrations/0005_journal_import.sql` | **Applied locally** | `plan_imports`, `coach_notes` (server-only), session source/Instinct id/notes/hand-edit time, named exercises and timed sets, actual distance/time/HR/RPE in `workout_logs`; the public `anon` role has no access to anything |
| `supabase/migrations/0006_apply_import.sql` | **Applied locally** | `steady_apply_import`: applies a confirmed import in one transaction (all or nothing), refuses to change or remove logged sessions, links notes to the session and its log; server-only |
| `supabase/tests` | **49/49 pass** | `athlete_permissions` (19), `journal_access` (12), `apply_import` (13), `pasted_notes` (5); run `pnpm exec supabase test db` |
| `apps/worker` | Sync, matching and push implemented | Garmin client is a stub on purpose: implement from Garmin's docs. Must fill `distanceM` |
| `apps/web` | **Journal v1 built; dummy trial 33/33** | Passcode once per device (signed httpOnly cookie, checked by middleware and again by every data call; secrets verified absent from the browser bundle). Today, Plan (week view, Import with preview, overrides, confirm), session (plan vs done, run/class log, quick edit), strength logger (sets saved as you go, rest timer, effort), Coach Notes (Hebrew RTL, suggestion apart from the plan, dismiss), Progress (plan vs done, 8 weeks). **Log a workout** any time, planned or not: start a gym workout on the spot (pick library or own exercises, add sets) or record a run/Pilates/yoga; such sessions are marked as added by you and an import never matches, replaces or removes them. **Send to Instinct (route 3)**: each logged workout has "Copy summary" and "Open in Messages" (plain-text summary from core `workoutSummary`); "Paste Instinct's reply" saves the iMessage reply (Hebrew RTL) and an optional suggestion as a Coach Note linked to the workout (migration 0007, source pasted); never changes the plan. Trial: `pnpm --filter @steady/web trial` (33/33) |

## Next steps
1. Owner tries it in the browser (local): unlock, import `docs/examples/week.json`, log sessions, import `docs/examples/notes.json`.
2. Owner's real passcode (`pnpm --filter @steady/web passcode <passcode>`, paste into `.env`).
3. "Add to plan" for a Coach Notes suggestion (through the same preview); Settings for the owner's limits.
4. Hosting for the iPhone (free hosted Supabase + app hosting; HTTPS, so the cookie is Secure), offline logging, then Garmin sync of completed runs (needs Garmin developer access).
5. Later: new nutrition features, deeper charts.
