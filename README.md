# Steady

An AI-coached personal training app. **Coach** (Claude with the `steady-coach` skill) runs training and nutrition through the coach tools; the athlete uses a calm, installable iPhone web app.

- `docs/BRIEF.md`: full product and build brief
- `docs/STATUS.md`: what is built and what is next
- `CLAUDE.md`: rules for Claude Code
- `coach/SKILL.md`: the coach's playbook

```
apps/web       Next.js PWA (athlete app + owner console)
apps/mcp       Coach tools MCP server (connect in Claude as a custom connector)
apps/worker    Garmin sync, activity matching, web push
packages/core  Pure, tested rules: nutrition, per-meal split, guardrails, progression, red flags
supabase/      Schema, RLS, seed exercises
```

Quick start: copy `.env.example` to `.env`, then `pnpm install && pnpm --filter @steady/core test`.
