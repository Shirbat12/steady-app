# Status (updated 2026-12-13)

**Phase 1 (Foundation): done.** Core tests pass, `pnpm typecheck` clean, migrations and seed applied to local Supabase (Postgres 17).
**Phase 2 (Coach tools): done for strength-only plans.** `pnpm --filter @steady/mcp smoke` passes 36/36 against local Supabase: tools list, draft → check → publish, violating plans refused, owner limits applied, paused coach, every write in `coach_changes`.
**Next: multi-sport training** (owner decision 2026-12-13, see BRIEF section 2).

| Part | State | Notes |
| --- | --- | --- |
| `packages/core` | **Done, tested** (34 tests) | Nutrition engine, per-meal split (meal kcal add up exactly), nutrition + plan guardrails, owner limits (`parseOwnerLimits`), progression, red flags, Garmin activity matching |
| `supabase/migrations/0001_init.sql` | **Applied locally** | 22 tables, RLS on all of them, signup trigger |
| `supabase/migrations/0002_tighten_athlete_updates.sql` | **Applied locally** | Column-level grants: athlete may only mark messages read, set session status, edit onboarding fields in profiles and edit settings (no insert/delete) |
| `supabase/migrations/0003_owner_limits_remove_at_risk.sql` | **Applied locally** | `settings.limits` (owner-editable guardrail limits, must be a JSON object); `profiles.nutrition_at_risk` dropped |
| `supabase/tests/athlete_permissions.test.sql` | **15/15 pass** | pgTAP; run `pnpm exec supabase test db` |
| `supabase/seed.sql` | **Applied locally** | 20 starter exercises with 3 cues each |
| `apps/mcp` | **21 tools, smoke test 36/36** | `pnpm --filter @steady/mcp dev` (loads root `.env`), then `pnpm --filter @steady/mcp smoke`. Local test user `athlete@steady.local` (profile = brief worked example) |
| `apps/worker` | Sync, matching and push implemented | Garmin client is a stub on purpose: implement from Garmin's personal API docs |
| `apps/web` | Scaffold only, not installed or built | Layout, tokens, manifest, service worker (push), tab bar, Settings form fields, stub pages with TODOs per screen |
| `coach/SKILL.md` | Updated 2026-12-13 | Owner limits, deload warning, paused chat, no eating category |

## Next steps
1. **Multi-sport model** (planned with the owner 2026-12-13):
   - Session types `strength`, `run`, `pilates`, `yoga`. Runs: run type (easy, long, tempo, intervals, recovery, race), distance or time, effort or pace, interval structure. Pilates and yoga: scheduled and counted only.
   - Settings: weekly min-max per type, race (date, distance, goal time), running level (weekly km, longest recent run, recent race time or easy pace).
   - Guardrails (owner-editable defaults): sessions per type within range; <= 2 sessions per day; >= 1 easy day (yoga or rest); <= 2 hard runs per week, not on consecutive days; weekly running distance +10% max; long run growth <= max(+10%, +1.5 km) vs longest run in the last 3 weeks; long run > 60% of weekly distance = warning; taper in the last 2 weeks = warning; strength rules apply to strength sessions only; session length per type.
   - Update `draft_week` / `update_session`, the coach skill (combined week, race plan), the smoke test and the brief.
2. Phase 3 (app shell) using the design canvas screenshots.
