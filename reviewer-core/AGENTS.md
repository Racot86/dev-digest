# reviewer-core (@devdigest/reviewer-core)

## Iron rule
No I/O — no DB, fs, GitHub, or persistence. Only the injected `LLMProvider`. The same code
runs in the studio (server) and in CI. Keep it pure.

## Before answering
Search `reviewer-core/docs/`, `reviewer-core/specs/`, `reviewer-core/INSIGHTS.md` first, then code.

## Conventions (not obvious from code)
- Pure engine: diff + repo map → prompt → LLM → structured findings → grounding gate. No HTTP, no DB — the server calls it.
- It has no copy of the contracts: `@devdigest/shared` resolves to `../server/src/vendor/shared` via tsconfig paths.
- Consumed by the server through the `@devdigest/reviewer-core` path alias (source, not a build).
- The grounding gate (`src/grounding.ts`) is mandatory; score is computed from findings that SURVIVED grounding, not the model's self-report.
- skills/memory/specs arrive as RESOLVED strings (slug→body is the caller's job).
- Uses npm (`package-lock.json`), unlike server/client (pnpm).

## Commands
`npm test` · `npm run typecheck`

## Use when
- Review pipeline overview → `reviewer-core/README.md`
- Deep-dives → `reviewer-core/docs/` · specs → `reviewer-core/specs/` · gotchas/findings → `reviewer-core/INSIGHTS.md`
