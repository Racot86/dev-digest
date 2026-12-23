# Workflow Retro Ledger

One row per `/workflow-retro` run, so multi-agent runs can be compared over time.
Cost uses per-model rates verified via the `claude-api` skill at retro time (rates drift).

| date | label | agents | tool calls | in→out tok | cache hit | wall | parallelism | cost | top recommendation |
|------|-------|--------|------------|-----------|-----------|------|-------------|------|--------------------|
| 2026-06-30 | spec-project-context | 5 (1+4 nested) | n/a | 33k→79k (8.1M cache-read) | 85% | 22.9m | 1.4× | $11.89 | Give spec-creator `Edit` so it revises in place instead of rewriting the whole spec each turn (already fixed) |
| 2026-06-30 | run-plan-project-context | 21 (all depth-1) | n/a | 20k→197k (86.5M cache-read) | 95% | ~46m | ~1.4× | ≈$50 (est) | Decide e2e inclusion *before* dispatch — T17 ran ~484s / 20k out / 82 tools, then was fully reverted |
| 2026-12-23 | l07-worktree-fanout (A multi-agent-review ∥ B export-to-ci) | 26 (all depth-1; 13 A + 13 B, incl. 2 spec re-spawns) | 536 (A 253, B 283) | 1.7k→1.01M (83.7M cache-read) | 93% | 37m fan-out (spec→both review-clean) + 14m merge phase (self-review→B merged); calendar 7.4 d | 2.2× | $51.24 (upper bound) | Put a watchdog/timeout on long agents — both first spec agents hung 2.3 h on a DNS outage and had to be re-spawned |

## Parallel against sequential

`l07-worktree-fanout`, spec retry to the last fix, busy time from the agent journals:

| | wall time | tokens and cost |
|---|---|---|
| Feature A alone | 29.7 min | |
| Feature B alone | 34.1 min | |
| One after the other (estimate: A + B) | 63.8 min | same work, so about $51 |
| In parallel worktrees (measured) | 35.4 min busy, 37 min span | $51.24 (upper bound) |

Running in parallel saves calendar time (about 28 min, 1.8×), not tokens. The sequential row is an
estimate: the features were not run one after the other, and it leaves out orchestration in both rows.

