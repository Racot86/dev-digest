# Spec — run cost and PR-list aggregates (L01 lab)

## Problem
A reviewer could not see what a review cost or what state a PR is in without
opening it. The engine already returned `costUsd`, but the server discarded it.

## Scope (server)
1. Persist the cost of every run: `agent_runs.cost_usd`, nullable.
2. Return it on `RunSummary` and `RunStats`.
3. Return per-PR `cost_usd` and `findings` from `GET /repos/:id/pulls`.

## Rules
- A run's cost is stored as reported by the engine; the server never recomputes it.
- Failed and cancelled runs store `null`.
- PR-list COST = sum over all `done` runs of the PR that have a price. No priced
  run → `null` (not `0`).
- PR-list FINDINGS = findings of the latest `kind = 'review'` review of each agent.
- PR-list SCORE = score of the newest review.
- Clicking or hovering in the list triggers no request and no model call.

## Out of scope
Budgets, per-model breakdowns, a stored batch/session id, denormalised counters.

## Acceptance
- A fresh run on a priced model has a non-null `cost_usd` in `GET /pulls/:id/runs`
  and in its trace stats.
- Re-running one agent on a PR raises the PR's COST and replaces (does not add to)
  that agent's findings in the list.
- A PR with no run returns `cost_usd: null`, `findings: null`.

## Tests
`test/pulls-aggregates.test.ts` (grouping rules), `test/contracts.test.ts`
(contract fixture includes `cost_usd`).
