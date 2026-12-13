# Steady

A personal training journal. The owner's coach app, **Instinct**, plans the week (running, Pilates, yoga, strength) and writes Coach Notes; Steady imports its files (with a preview before anything changes), shows the plan, and records what was actually done and how it felt. Installable on iPhone as a web app.

- `docs/STATUS.md`: what is built and what is next
- `docs/IMPORT_FORMAT.md`: the `steady.v1` file format for Instinct (examples in `docs/examples/`)
- `docs/BRIEF.md`: the original brief (section 2 says what still applies)
- `CLAUDE.md`: rules for Claude Code

```
apps/web       Next.js PWA: journal, plan import, Coach Notes
apps/worker    Garmin sync (completed runs), activity matching
packages/core  Pure, tested rules: import checks and preview, nutrition, per-meal split, progression
supabase/      Schema, access rules, seed exercises
```

Quick start: copy `.env.example` to `.env`, then `pnpm install && pnpm --filter @steady/core test`.
