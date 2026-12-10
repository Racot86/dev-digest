# Insights — e2e

Non-obvious findings and gotchas for this package, so the next session does not
relearn them. Append-only — entries are captured by the `engineering-insights`
skill (`.claude/skills/engineering-insights/SKILL.md`).

## What Works

## What Doesn't Work

- **2026-11-29** — A flow cannot assert that something is gone: steps pass or fail on the `agent-browser` exit code, and `wait --text` only waits for presence. For the severity filter the flow proves the counter exists and the matching card is still shown; "the other card disappeared" has to stay in the component test. Evidence: `e2e/run.ts:73`, `e2e/specs/08-severity-counters.flow.json`, `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.test.tsx`.

## Codebase Patterns

- **2026-11-29** — Seeded PR #482 has exactly one review with one CRITICAL ("Hardcoded Stripe secret key in commit") and one WARNING ("N+1 query in user list endpoint"), so the severity counters read `1 CRITICAL` / `1 WARNING` / `0 SUGGESTION`. Flows may hard-code those labels; any change to the seed breaks them. Evidence: `server/src/db/seed.ts:150`, `e2e/specs/08-severity-counters.flow.json`.
- **2026-11-29** — Counter chips are real `<button>`s whose accessible name is the rendered label, so `find role button click --name "1 WARNING"` targets them without test ids. Evidence: `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/SeverityCounters.tsx`, `e2e/specs/08-severity-counters.flow.json`.
- **2026-12-06** — Flow `10` cannot build the deep-link URL up front because the repo id is data-dependent; it clicks through the PR list, then hard-loads `location.pathname + '?tab=diff&file=…&line=12'` with `agent-browser eval`. The `eval` subcommand and the brief focus buttons' accessible name (the `focus.itemAria` aria-label `Open src/config.ts:12 in Files changed`, not the visible `file:line — reason` text) were not run under the real CLI. Evidence: `e2e/specs/10-diff-deep-link.flow.json`, `client/src/app/repos/[repoId]/pulls/[number]/_components/PrBriefCard/FocusList.tsx:35`.
- **2026-12-06** — The seeded `src/config.ts` patch adds `stripeSecretKey` at new-file line 12 (hunk `+11,4`), so flows 09/10 wait on that text; changing `CONFIG_PATCH` breaks both. Evidence: `server/src/db/seed.ts:14`.

## Tool & Library Notes

- **2026-11-29** — `npm test` / `./scripts/e2e.sh` need the `agent-browser` CLI installed globally (plus its Chrome download); it is not a dependency in `e2e/package.json`, so `npm ci` does not provide it and the suite cannot start on a machine without it. `npm run typecheck` works without it but only checks `run.ts`, not the flow JSON. Evidence: `e2e/package.json:9`, `e2e/README.md` ("Run locally"), `scripts/e2e.sh:51`.

## Recurring Errors & Fixes

## Session Notes

### 2026-11-29 — flow for the severity counters (L01 homework)
- Added `specs/08-severity-counters.flow.json` and a coverage row in `README.md`.
- Not executed: `agent-browser` is not installed on this machine and the fork has no GitHub Actions runs, so nothing ran the suite. The same steps were checked by hand in the app against the seeded PR #482 (counters `1 CRITICAL` / `1 WARNING` / `0 SUGGESTION`, buttons found by name).

## Open Questions

- **2026-11-29** — Flow `08` is unverified under the real runner; run `./scripts/e2e.sh` once `agent-browser` is installed and fix the locators if the CLI matches accessible names differently.
