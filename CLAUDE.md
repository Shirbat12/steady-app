# Steady: working rules for Claude Code

Steady is the owner's personal training journal (one user, for fun and their own goals): the plan, what was actually done, and how it felt. **Coach: Claude, on trial since 2026-12-14** (owner decision), through the coach tools in `apps/coach` (local MCP server, `.mcp.json`) and the skill `.claude/skills/steady-coach`. Claude reads the journal, writes Coach Notes, and proposes weeks that the owner reviews and confirms in the app; it never changes the plan directly. The owner also uses **Instinct** (an iMessage coach): Instinct files can still be imported, and its replies pasted as Coach Notes.

Read `docs/STATUS.md` first (what is built, what is next), then `docs/IMPORT_FORMAT.md` (the file format agreed with Instinct). `docs/BRIEF.md` holds the original brief; its section 2 lists which parts still apply.

## Rules
- Decisions in BRIEF section 2 are final unless the owner changes them.
- `packages/core` is pure and fully tested. Write or update tests first for any rule change. Never put import checks, nutrition or progression maths in UI code; import from `@steady/core`.
- An import never changes the plan without the owner confirming the preview. Done/partly done/skipped sessions are never changed by an import; hand edits and past sessions are kept unless the owner picks the file's version. Big jumps are flags for review, never automatic changes.
- Coach Notes never change the confirmed plan. A suggestion becomes a session only when the owner adds it. A week Claude proposes (`propose_week`) is stored as a pending import and goes through the same preview and confirm.
- Gym workouts are built by fixed rules in core (`buildGymWorkout`: the owner picks upper or lower body; warm-up + 5 exercises, ~45 min). The owner has no gym experience: don't ask them to pick exercises.
- Runs can be logged with one tap; distance, time and heart rate come later (Garmin, once connected, or the owner).
- No login screen. Access is a passcode entered once per device; the server checks the signed cookie on every request. Only server code (`apps/web` server routes/actions, `apps/worker`) holds `SUPABASE_SERVICE_ROLE_KEY`; the browser never talks to the database. Always filter by `STEADY_ATHLETE_ID`.
- Do not invent third-party API endpoints (Garmin, Open Food Facts, USDA FoodData Central). Read their docs; if unsure, ask the owner. `apps/worker/src/garmin/client.ts` is intentionally unimplemented.
- No meal ideas, recipes or meal plans anywhere in the product.
- Trials use dummy data only.
- UI follows the tokens in `apps/web/app/globals.css` and the design screenshots (dark-first, lime only for primary actions, violet for everything from Coach/Instinct, tap targets >= 44 px). Hebrew text is shown right-to-left (`dir="auto"`).
- Keep it light: personal, single-user, 16 GB laptop. No multi-user or scale features unless asked.
- Keep changes small. Run `pnpm typecheck` and `pnpm test` before saying a task is done.

## Commands
- `pnpm install` (pnpm 10, Node >= 20)
- `pnpm --filter @steady/core test` (core rules) · `pnpm --filter @steady/core build` (before typechecking apps that import it)
- `pnpm --filter @steady/web dev` (app) · `pnpm --filter @steady/web build && pnpm --filter @steady/web start -H 127.0.0.1` (production mode, lighter)
- `pnpm --filter @steady/web passcode <passcode>` (hash for `STEADY_PASSCODE_HASH`) · `TRIAL_PASSCODE=<dev passcode> pnpm --filter @steady/web trial` (dummy-data trial through the real server actions; fresh local database)
- `pnpm --filter @steady/coach build` (coach tools; Claude Code starts them from `.mcp.json` in the repo root, with local Supabase running) · `pnpm --filter @steady/coach smoke` (calls every tool on dummy data)
- `pnpm --filter @steady/worker sync:once` (Garmin sync once, after the client is implemented)
- Database (needs Docker Desktop running; the Supabase CLI is a dev dependency). Only db, rest, auth and kong run: Studio, realtime, storage and the test mailbox are off in `supabase/config.jsonc` to save ~850 MB RAM; keep them off unless a feature truly needs one. `pnpm exec supabase start`; `pnpm exec supabase migration up` applies new migrations; `pnpm exec supabase db reset` rebuilds from zero (wipes local data).
- Start Docker Desktop and Supabase only when working on the app; afterwards `pnpm exec supabase stop` and quit Docker Desktop. Don't leave dev servers running. WSL is capped at 2 GB in `%USERPROFILE%\.wslconfig`; analytics and edge runtime are off in `supabase/config.jsonc`.
- `pnpm exec supabase test db` (pgTAP tests in `supabase/tests`). Run after any migration or access change. Never edit an applied migration; add a new numbered one.
- The first AI-coach server (`apps/mcp`, old schema) is in git history at commit `1e52399`; `apps/coach` replaced it on 2026-12-14.
