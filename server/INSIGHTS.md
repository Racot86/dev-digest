# Insights — server

Non-obvious findings and gotchas for this package, so the next session does not
relearn them. Append-only — entries are captured by the `engineering-insights`
skill (`.claude/skills/engineering-insights/SKILL.md`).

## What Works

## What Doesn't Work

- **2026-11-28** — Do not trigger `POST /pulls/:id/review` for a PR whose detail was never loaded: the diff loader falls back from `git diff` to the persisted `pr_files` patches, and those are only written by `GET /pulls/:id`. With neither available the diff is empty and the run does NOT fail — the model "approves" an empty diff with score 100 (observed: 2991 tokens in, 0 findings, "The diff is empty"). The UI never hits this because you open the PR first; scripts and tests must call `GET /pulls/:id` before running a review. Evidence: `server/src/modules/reviews/diff-loader.ts:29`, `server/src/modules/reviews/run-executor.ts:105`.

## Codebase Patterns

## Tool & Library Notes

- **2026-11-28** — Keys in `server/.env` are read only at process start: after editing the file, `GET /settings/secrets-status` keeps reporting `false` until the API is restarted. Keys saved through Settings → API Keys go to `~/.devdigest/secrets.json`, take effect immediately and override env. Evidence: `server/src/adapters/secrets/local.ts:38`, `server/src/platform/config.ts:101`.

## Recurring Errors & Fixes

## Session Notes

### 2026-11-28 — first reviewer runs on demo PR #4 (L01 homework)
- General Reviewer (deepseek-v4-flash, single pass): 3680 tokens in / 3080 out, ~29 s, repo map 1489 tokens, grounding 4/4.
- Appending project rules to the system prompt changed what was reported (exfiltration and missing-test findings appeared, timeout + status merged) but also inflated severity: three CRITICALs, every confidence 1.0, score 0.

## Open Questions
