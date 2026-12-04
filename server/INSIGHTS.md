# Insights — server

Non-obvious findings and gotchas for this package, so the next session does not
relearn them. Append-only — entries are captured by the `engineering-insights`
skill (`.claude/skills/engineering-insights/SKILL.md`).

## What Works

## What Doesn't Work

- **2026-11-28** — Do not trigger `POST /pulls/:id/review` for a PR whose detail was never loaded: the diff loader falls back from `git diff` to the persisted `pr_files` patches, and those are only written by `GET /pulls/:id`. With neither available the diff is empty and the run does NOT fail — the model "approves" an empty diff with score 100 (observed: 2991 tokens in, 0 findings, "The diff is empty"). The UI never hits this because you open the PR first; scripts and tests must call `GET /pulls/:id` before running a review. Evidence: `server/src/modules/reviews/diff-loader.ts:29`, `server/src/modules/reviews/run-executor.ts:105`.

## Codebase Patterns

- **2026-11-29** — PR-list values (score, findings, cost) are computed on read in `GET /repos/:id/pulls` with `IN` queries and JS grouping; nothing is denormalised onto `pull_requests`. The grouping rules are pure functions so they can be unit-tested without Postgres: FINDINGS = latest review of each agent, COST = sum of all `done`, priced runs. Evidence: `server/src/modules/pulls/aggregates.ts`, `server/src/modules/pulls/routes.ts:119`, `server/test/pulls-aggregates.test.ts`.
- **2026-11-29** — The shape of `completeAgentRun`'s values is declared twice — in `repository/run.repo.ts` and in the wrapper interface in `repository.ts` — and both must gain a new field (here `costUsd`) or typecheck fails. Evidence: `server/src/modules/reviews/repository/run.repo.ts:151`, `server/src/modules/reviews/repository.ts:159`.

## Tool & Library Notes

- **2026-11-28** — Keys in `server/.env` are read only at process start: after editing the file, `GET /settings/secrets-status` keeps reporting `false` until the API is restarted. Keys saved through Settings → API Keys go to `~/.devdigest/secrets.json`, take effect immediately and override env. Evidence: `server/src/adapters/secrets/local.ts:38`, `server/src/platform/config.ts:101`.

## Recurring Errors & Fixes

- **2026-11-29** — Every API route answering 500 with "Failed query: select … from \"users\"" right after start means Postgres is not reachable (cause `ECONNREFUSED`), not a schema problem: Docker Desktop was not running, so the `devdigest-postgres` container was down. Start Docker; the container comes back and the API recovers without a restart. Evidence: `server/src/modules/_shared/context.ts`, `docker-compose.yml`.

## Session Notes

### 2026-11-28 — first reviewer runs on demo PR #4 (L01 homework)
- General Reviewer (deepseek-v4-flash, single pass): 3680 tokens in / 3080 out, ~29 s, repo map 1489 tokens, grounding 4/4.
- Appending project rules to the system prompt changed what was reported (exfiltration and missing-test findings appeared, timeout + status merged) but also inflated severity: three CRITICALs, every confidence 1.0, score 0.
### 2026-11-29 — run cost and PR-list findings (L01 lab, after mentor review)
- Merged the lab branch `upstream/lesson-1-lab/run-cost` (migration `0010`, `agent_runs.cost_usd`, cost on `RunSummary` / `RunStats` / `PrMeta`).
- Changed the list aggregates from the lab's 120-second "latest batch" window to explicit rules asked for in review: COST = all successful runs, FINDINGS = latest run of each agent.
- Runs made before the column existed have `cost_usd = null` and show "—"; a fresh General Reviewer run on demo PR #4 stored $0.00062.

## Open Questions
