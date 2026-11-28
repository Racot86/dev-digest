# Insights — reviewer-core

Non-obvious findings and gotchas for this package, so the next session does not
relearn them. Append-only — entries are captured by the `engineering-insights`
skill (`.claude/skills/engineering-insights/SKILL.md`).

## What Works

## What Doesn't Work

- **2026-11-28** — A finding about REMOVED code cannot cite the removed lines: grounding checks the line range against the new side of the diff hunks, so "DELETE /repos/:id removed" anchored on the old line numbers (43-47) was dropped (`6/7 passed`), while the same finding anchored on a surviving line near the deletion passed. Reviewer prompts and skills should tell the model to anchor removals on the nearest line that still exists in the hunk. Evidence: `reviewer-core/src/grounding.ts:78`.

## Codebase Patterns

- **2026-06-14** — `reviewPullRequest` already returns `tokensIn`/`tokensOut`/`costUsd` in `ReviewOutcome` — consumers wanting cost should READ it from the outcome, not recompute (zero extra model calls). Cost is accumulated per chunk and goes `null` if ANY chunk lacked a cost (conservative). The OpenRouter provider prefers the real `usage.cost` and falls back to `estimateCost`. Evidence: `reviewer-core/src/review/run.ts:110,184`, `src/llm/openrouter.ts`.

## Tool & Library Notes

## Recurring Errors & Fixes

## Session Notes

## Open Questions
