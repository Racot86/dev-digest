# Insights — reviewer-core

Non-obvious findings and gotchas for this package, so the next session does not
relearn them. Append-only — entries are captured by the `engineering-insights`
skill (`.claude/skills/engineering-insights/SKILL.md`).

## What Works

## What Doesn't Work

- **2026-11-28** — A finding about REMOVED code cannot cite the removed lines: grounding checks the line range against the new side of the diff hunks, so "DELETE /repos/:id removed" anchored on the old line numbers (43-47) was dropped (`6/7 passed`), while the same finding anchored on a surviving line near the deletion passed. Reviewer prompts and skills should tell the model to anchor removals on the nearest line that still exists in the hunk. Evidence: `reviewer-core/src/grounding.ts:78`.

## Codebase Patterns

- **2026-06-14** — `reviewPullRequest` already returns `tokensIn`/`tokensOut`/`costUsd` in `ReviewOutcome` — consumers wanting cost should READ it from the outcome, not recompute (zero extra model calls). Cost is accumulated per chunk and goes `null` if ANY chunk lacked a cost (conservative). The OpenRouter provider prefers the real `usage.cost` and falls back to `estimateCost`. Evidence: `reviewer-core/src/review/run.ts:110,184`, `src/llm/openrouter.ts`.

- **2026-11-29** — `reviewPullRequest` already returns `tokensIn` / `tokensOut` / `costUsd`; a consumer that wants cost reads it from the outcome and never recomputes it. Cost is added up per LLM call, and one unpriced call turns the whole run's cost into `null` (no partial sum); a real `0` stays `0`. Evidence: `reviewer-core/src/review/run.ts:159`, `reviewer-core/src/review/run.ts:184`, `reviewer-core/test/run.test.ts` (`costUsd accumulation`).
- **2026-11-29** — The score on screen is not the model's: `scoreFromFindings` recomputes it from the findings that survived grounding (100 − 35/CRITICAL − 12/WARNING − 3/SUGGESTION, clamped at 0). Three CRITICALs therefore always give 0, whatever the model wrote. Evidence: `reviewer-core/src/review/reduce.ts:13`, `reviewer-core/src/review/run.ts:208`.
- **2026-11-29** — `strategy: 'map-reduce'` on a one-file diff still runs single-pass, and `auto` needs both more than 400 changed lines and more than one file. A test that wants several LLM calls must pass a multi-file diff. Evidence: `reviewer-core/src/review/run.ts:115`, `reviewer-core/src/review/run.ts:30`.

## Tool & Library Notes

- **2026-11-29** — The package is not standalone in tests: `test/run.test.ts` imports `MockLLMProvider` / `MockGitClient` from `../../server/src/adapters/mocks.js`, and `@devdigest/shared` resolves to the server's vendored copy. `npm test` here fails without the `server/` sources checked out next to it. Evidence: `reviewer-core/test/run.test.ts:3`, `reviewer-core/vitest.config.ts:9`, `reviewer-core/tsconfig.json:22`.
- **2026-11-29** — `MockLLMProvider` always reports `costUsd: 0.001`, so it cannot exercise unpriced or mixed-price runs; write a small inline `LLMProvider` that returns a chosen cost per call instead. Evidence: `server/src/adapters/mocks.ts:101`, `reviewer-core/test/run.test.ts` (`pricedProvider`).

## Recurring Errors & Fixes

## Session Notes

### 2026-11-29 — run cost (L01 lab) seen from the engine
- No engine change was needed for the cost feature: the outcome already carried `costUsd`; the server was dropping it.
- Added three tests for cost accumulation (sum over chunks, `null` on an unpriced chunk, real zero). 26 tests green.
- Real run on demo PR #4 (deepseek-v4-flash, single pass): 3865 tokens in / 941 out, cost $0.00062 taken from OpenRouter's `usage.cost`.

## Open Questions
