# Steady: working rules for Claude Code

Read `docs/BRIEF.md` first (product, decisions, data model, rules, coach tools, phases). Then read `docs/STATUS.md` to see what is already built.

## Rules
- Decisions in BRIEF section 2 are final unless the owner changes them.
- Work phase by phase (BRIEF section 11). Meet each phase's acceptance criteria before moving on; ask before skipping.
- `packages/core` is pure and fully tested. Write or update tests first for any rule change. Never put nutrition or progression maths in prompts or UI code; import from `@steady/core`.
- Every coach write goes through guardrails and `coach_changes` (why + science). No exceptions.
- The service-role key is used only in `apps/mcp` and `apps/worker`. Always filter by `athlete_id`.
- Do not invent third-party API endpoints (Garmin, Open Food Facts, USDA FoodData Central). Read their docs; if unsure, ask the owner. `apps/worker/src/garmin/client.ts` is intentionally unimplemented.
- No meal ideas, recipes or meal plans anywhere in the product.
- Every onboarding answer must be editable in Settings.
- UI follows the tokens in `apps/web/app/globals.css` (from BRIEF section 7): dark-first, lime only for primary actions, violet for everything from Coach, tap targets >= 44 px.
- The coach's behaviour lives in `coach/SKILL.md`. If you add, rename or change a coach tool, update the skill's tool table in the same change.
- Keep changes small. Run `pnpm typecheck` and `pnpm test` before saying a task is done.

## Commands
- `pnpm install` (pnpm 10, Node >= 20)
- `pnpm --filter @steady/core test` (core rules)
- `pnpm --filter @steady/core build` (build core before typechecking apps that import it)
- `pnpm --filter @steady/mcp dev` (coach tools server on :8787, POST /mcp/<MCP_SECRET>)
- `pnpm --filter @steady/mcp inspect` (MCP Inspector)
- `pnpm --filter @steady/web dev` (app)
- `pnpm --filter @steady/worker sync:once` (Garmin sync once, after the client is implemented)
- Database (needs Docker Desktop running; the Supabase CLI is a dev dependency): `pnpm exec supabase start`, then `pnpm exec supabase db reset` applies `supabase/migrations` and `supabase/seed.sql`.
- Keep it light (personal, single-user project on a 16 GB laptop): start Docker Desktop and `pnpm exec supabase start` only when working on the app; afterwards `pnpm exec supabase stop` and quit Docker Desktop. Don't leave dev servers running. WSL is capped at 4 GB in `%USERPROFILE%\.wslconfig`; analytics and edge runtime are off in `supabase/config.jsonc`.
- `pnpm exec supabase test db` (pgTAP tests in `supabase/tests`: what the athlete may and may not change). Run after any migration or RLS change. Never edit an applied migration; add a new numbered one.
