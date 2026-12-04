# Insights — client

Non-obvious findings and gotchas for this package, so the next session does not
relearn them. Append-only — entries are captured by the `engineering-insights`
skill (`.claude/skills/engineering-insights/SKILL.md`).

## What Works

- **2026-11-28** — Deriving list filters and their counters from one pure helper keeps them in sync: `countBySeverity(confidentFindings(...))` and `visibleFindings(...)` share the same confidence filter, so a counter always equals the number of cards its level shows, with or without "Hide low confidence". Evidence: `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/helpers.ts:5`.
- **2026-11-29** — A hover popover inside the PR-list table must render in a portal with `position: fixed`: the table card has `overflow: hidden` and clips anything positioned inside it. `FindingsHoverCard` measures the anchor on open and closes on page scroll. Evidence: `client/src/components/FindingsHoverCard/FindingsHoverCard.tsx:3`.

## What Doesn't Work

- **2026-11-28** — Do not build severity UI from `SEV` keys or `SEVERITY_ORDER`: the UI token type has four levels (incl. `INFO`) while the API contract has three, so iterating the tokens renders a level the server can never send. Iterate `SEVERITY_LEVELS` (typed against the `Severity` contract) and only *look up* colours in `SEV`. Evidence: `client/src/vendor/ui/primitives/tokens.ts:3`, `client/src/vendor/shared/contracts/findings.ts:11`, `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/constants.ts:10`.

## Codebase Patterns

- **2026-11-28** — Findings reach the UI in one request: `usePrReviews(prId)` → `GET /pulls/:id/reviews` (query key `["reviews", prId]`) returns every review with its `findings[]`; the PR page hands them to `FindingsTab` → `ReviewRunAccordion` → `FindingsPanel`. Accept/dismiss invalidates that same key, so anything derived from the `findings` prop (counters, filters) refreshes without extra wiring. Evidence: `client/src/lib/hooks/reviews.ts:51`, `client/src/lib/hooks/reviews.ts:157`.
- **2026-11-28** — `blockers` in the run header is not a severity count: it is CRITICAL findings that are not dismissed, so it can be lower than the CRITICAL counter in the run body. Evidence: `client/src/app/repos/[repoId]/pulls/[number]/_components/ReviewRunAccordion/ReviewRunAccordion.tsx:56`.
- **2026-11-29** — The PR list's columns are three parallel lists that must change together: the CSS grid template `GRID`, the header keys `COLUMN_KEYS`, and the cells rendered in `PRRow`. Adding FINDINGS and COST meant one new track, one key and one cell each. Evidence: `client/src/app/repos/[repoId]/pulls/constants.ts:28`, `client/src/app/repos/[repoId]/pulls/constants.ts:43`, `client/src/app/repos/[repoId]/pulls/_components/PRRow/PRRow.tsx:72`.
- **2026-11-29** — Missing cost and zero cost are different states everywhere: `formatCost(null)` is "—" and `formatCost(0)` is "$0.00"; sub-cent amounts keep about two significant figures (`$0.00062`). Use `formatCost` / `RunCostBadge`, never `toFixed(2)`. Evidence: `client/src/lib/cost.ts:14`, `client/src/components/RunCostBadge/RunCostBadge.tsx:25`.

## Tool & Library Notes

- **2026-11-28** — In RTL tests the vendored `Toggle` is reachable as `getByRole("switch")` (it has no accessible name), and component tests render inside `NextIntlClientProvider` fed with the real `messages/en/*.json`, so assertions use the shipped strings. Evidence: `client/src/vendor/ui/primitives/Toggle.tsx:15`, `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.test.tsx:40`.

## Recurring Errors & Fixes

- **2026-11-28** — Importing a runtime VALUE from `@devdigest/shared` in client code (e.g. the `Severity` Zod enum for `Severity.options`) passes `pnpm test` and `pnpm typecheck` but breaks the Next/webpack build with "Module not found: Can't resolve './contracts/findings.js'": the vendored barrel re-exports with `.js` extensions, which only vitest/tsc resolve. Every existing client import of it is `import type` (erased at build). Fix: import types only and keep runtime literals local, typed with `satisfies` + an exhaustiveness check. Evidence: `client/src/vendor/shared/index.ts:17`, `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/constants.ts:10`.
- **2026-11-28** — React logs "Updating a style property during rerender (borderColor) when a conflicting property is set (borderLeftColor)" (shown as a Next dev-overlay issue) when a style object mixes the `borderColor` shorthand with a side longhand and one of them changes between renders. `FindingCard` did this on every focus change; fixed by using per-side longhands only. Evidence: `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/styles.ts:10`.

## Session Notes

### 2026-11-28 — severity counters on a review run (L01 homework)
- Added `SeverityCounters` above the card list in `FindingsPanel`; filter state is local to each run's panel, so runs filter independently.
- Counters are computed after the confidence filter and before the severity filter (numbers match the cards; they do not collapse to one level when a filter is active).
- A level with no findings renders `0` and is disabled unless it is the active one, so a filter can always be cleared.
- No server change: no route, migration, query or model call.
- Tests and typecheck were green while the dev build was broken (runtime import from `@devdigest/shared`) — only clicking through the real app caught it.
### 2026-11-29 — cost and findings on the list, Timeline and Trace drawer (L01 lab, after mentor review)
- The first submission skipped the lab's own feature; the mentor sent it back. Added COST and FINDINGS columns to the PR list, cost and severity chips to the Timeline, a COST card to the Trace drawer.
- The list chips (`FindingsCountChips`) hide empty levels and are not clickable; the run-body counters (`SeverityCounters`) show `0` and filter. Kept as two components.
- Checked in the running app on demo PR #4: list shows `2 critical · 1 warning` and `$0.00062`, Timeline shows `4,806 tok · $0.00062`, Trace drawer shows COST `$0.00062`; the older unpriced run shows "—".

## Open Questions

- The homework text asks an empty level to show `0`, while the reference screenshot hides it. Implemented `0` (text wins); switch to hiding if the mentor prefers the screenshot.
