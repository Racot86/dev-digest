# e2e (@devdigest/e2e)

## Before answering
Search `e2e/docs/`, `e2e/specs/`, `e2e/INSIGHTS.md` first, then code.

## Conventions (not obvious from code)
- Flows are declarative JSON in `specs/*.flow.json`, executed by `run.ts` through agent-browser — deterministic, no LLM calls.
- They run against the real stack (Postgres + API + web); `../scripts/e2e.sh` brings up a hermetic one.
- Uses npm (`package-lock.json`).

## Commands
`npm test` (stack already running) · `npm run e2e:hermetic`

## Use when
- How flows are written/run → `e2e/README.md`
- Deep-dives → `e2e/docs/` · flow specs → `e2e/specs/` · gotchas/findings → `e2e/INSIGHTS.md`
