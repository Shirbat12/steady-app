# Status (updated 2026-12-13)

**Phase 1 (Foundation): done.** Core tests pass, `pnpm typecheck` clean, migrations and seed applied to local Supabase (Postgres 17).
**Phase 2 (Coach tools): done, including multi-sport.** `pnpm --filter @steady/mcp smoke` passes 44/44 against local Supabase: tools list, draft → check → publish, violating plans refused, owner limits, multi-sport week (runs, pilates, yoga, strength), running rules, paused coach, every write in `coach_changes`.
**Next: phase 3 (app shell).**

| Part | State | Notes |
| --- | --- | --- |
| `packages/core` | **Done, tested** (46 tests) | Nutrition engine, per-meal split (meal kcal add up exactly), nutrition + plan guardrails incl. session types and running rules, owner limits (`parseOwnerLimits`), progression, red flags, Garmin activity matching |
| `supabase/migrations/0001_init.sql` | **Applied locally** | 22 tables, RLS on all of them, signup trigger |
| `supabase/migrations/0002_tighten_athlete_updates.sql` | **Applied locally** | Column-level grants: athlete may only mark messages read, set session status, edit onboarding fields in profiles and edit settings (no insert/delete) |
| `supabase/migrations/0003_owner_limits_remove_at_risk.sql` | **Applied locally** | `settings.limits` (owner-editable guardrail limits); `profiles.nutrition_at_risk` dropped |
| `supabase/migrations/0004_multisport.sql` | **Applied locally** | Session `type` + run details + intensity (database refuses malformed runs); settings: weekly targets per type, minutes per type, race, running level; `garmin_activities.distance_m` |
| `supabase/tests/athlete_permissions.test.sql` | **19/19 pass** | pgTAP; run `pnpm exec supabase test db` |
| `supabase/seed.sql` | **Applied locally** | 20 starter strength exercises with 3 cues each |
| `apps/mcp` | **21 tools, smoke test 44/44** | `pnpm --filter @steady/mcp dev` (loads root `.env`), then `pnpm --filter @steady/mcp smoke`. Local test user `athlete@steady.local`; the smoke test leaves it with a multi-sport profile and a placeholder half marathon |
| `apps/worker` | Sync, matching and push implemented | Garmin client is a stub on purpose: implement from Garmin's personal API docs. It must fill `distanceM` (running rules use it) |
| `apps/web` | Scaffold only, not installed or built | Layout, tokens, manifest, service worker (push), tab bar, Settings form fields, stub pages with TODOs per screen |
| `coach/SKILL.md` | Updated 2026-12-13 | Owner limits, deload warning, paused chat, multi-sport week, running and race plan |

## Known gaps
- Logging runs, pilates and yoga in the app (phase 3) and matching them to Garmin activities by type (phase 5). Today `workout_logs` has no type; it inherits it from the planned session.
- The owner's real race, running level and weekly targets are entered in onboarding / Settings (phase 3). Until then they can be set directly in Supabase Studio (table `settings`).
- Owner console (phase 7) is where limits, resume coach and clear flags will live; until then use Studio.

## Next steps
1. Phase 3 (app shell) using the design canvas screenshots: auth, onboarding (incl. weekly targets per type, race, running level), Settings (every answer + limits), Today (up to 2 sessions a day), session preview for every type, logger (strength sets; mark runs and classes done), summary.
