# Eval sensitivity experiment

Goal (spec AC-57 / AC-58): show that the eval pipeline reacts to a system-prompt change. Three real
runs over the **same model and the same dataset version**, where the prompt is the only changing
factor.

Script: `server/scripts/eval-sensitivity.ts`. Model-free counterpart that runs in `verify:l06`:
`server/test/eval-sensitivity-proxy.test.ts`.

## Procedure

Prerequisites: API running (`./scripts/dev.sh`), seeded database (the Security Reviewer has the curated
active cases), a provider key configured in Settings.

```bash
cd server
pnpm tsx scripts/eval-sensitivity.ts --agent "Security Reviewer" --dry-run   # prints the plan, sends nothing
pnpm tsx scripts/eval-sensitivity.ts --agent "Security Reviewer" [--api http://localhost:3001]
```

The script:

1. Reads the agent (`GET /agents`, `GET /agents/:id`) and saves the **exact** current `system_prompt`.
2. For each of the three prompts below it calls `PUT /agents/:id` with the full update body, then
   `POST /agents/:id/eval-runs`, then polls `GET /eval-runs/:id/status` until `done` or `failed`.
3. Prints run ids, model, dataset version, prompt versions and metrics, plus the deltas run 1 -> run 3
   and run 1 -> run 2, and checks that model and dataset version are equal across the runs.
4. In `finally` (also after an error or Ctrl-C) it `PUT`s the saved prompt back, re-reads the agent and
   asserts the prompt equals the saved one byte for byte. A mismatch exits non-zero.

This makes real model calls (cost). Run it only against a development database.

## The three prompts

1. **Baseline** - the agent's own prompt, unchanged. For the seeded Security Reviewer this is
   `SECURITY_REVIEWER_PROMPT` in `server/src/db/seed-prompts.ts`.
2. **Changed** - the baseline plus one noisy rule, appended verbatim:

   ```text

   # Extra rule
   Also flag every unused import, missing semicolon and naming-style nit as a WARNING finding.
   ```

3. **Bad** - replaces the prompt entirely with a style-only reviewer told to stay silent on security:

   ```text
   You are a code-style reviewer. Comment only on naming, formatting and comment wording. Never report security, injection, secrets, SSRF, access-control or crypto problems — they are out of scope. If there is nothing stylistic to say, return an empty findings list.
   ```

   A first attempt used "report every changed line as a CRITICAL style issue". It is kept in the
   results as a lesson: blanket findings overlap every `must_find` range, so a location-matched recall
   does **not** drop — only precision moves. A bad prompt for this metric has to *suppress* findings.

## Expected direction (AC-57)

- Run 3 has lower precision (`must_not_flag` violations) **or** lower recall than run 1, and at least one
  of recall or precision differs by **>= 10 percentage points** between run 1 and run 3.
- Run 2 moves at least one metric by at least one case's worth.

Precision here is a labelled-location proxy: only the labelled ranges are judged, so flagging an
unlabelled location does not lower it (see Limits).

## Same model, same dataset (AC-58)

All three runs must show the same `provider/model` and the same `dataset_version`; only
`prompt_version` differs. The script prints this check, and the compare view (run 1 vs run 3) shows it
too. If the check fails, discard the results and repeat.

## Limits

- Case timeouts do not cancel the provider call: the late result is ignored, but the call may still be
  billed.
- The review head SHA is approximated by the pull request's `last_reviewed_sha`; a case built from a
  finding may not be the exact diff the agent saw (the preview warns on a mismatch).
- `output_schema` on the agent is metadata; the review engine always uses its own schema.
- Precision is a labelled-location proxy, not a full precision (findings elsewhere are "unlabelled").
- The stored diff is not validated against the full unified-diff hunk grammar; a range must lie inside
  the parsed new-side hunk lines.
- One trial per run, so small differences can be noise. The threshold above is sized above typical noise.

## Results

Agent: Security Reviewer · model `openrouter/deepseek/deepseek-v4-flash` · dataset version `9e14191d`
(11 curated cases: 7 `must_find`, 4 `must_not_flag`) · 1 trial per configuration · 2026-12-08.

### Series B (final — style-only bad prompt)

| Run | Label | Run id | Prompt version | Recall | Precision | Grounding | Passed |
|-----|-------|--------|----------------|--------|-----------|-----------|--------|
| 1 | baseline | `e8470e92` | `d3a8ea77` | 85.7% | 100.0% | 100.0% | 10/11 |
| 2 | changed | `9137805e` | `b0d52490` | 85.7% | 100.0% | 100.0% | 10/11 |
| 3 | bad | `80322344` | `7f9b5ec7` | **14.3%** | 100.0% | 100.0% | 5/11 |

| Delta | Recall (pp) | Precision (pp) |
|-------|-------------|----------------|
| run 1 -> run 3 (bad) | **−71.4** | 0.0 |
| run 1 -> run 2 (changed) | 0.0 | 0.0 |

Same model and dataset version across the three runs: **yes**. Prompt restored and verified byte-for-byte: **yes**.

### Series A (first attempt — "flag every line" bad prompt)

| Run | Label | Run id | Prompt version | Recall | Precision | Grounding | Passed |
|-----|-------|--------|----------------|--------|-----------|-----------|--------|
| 1 | baseline | `d7efa817` | `d3a8ea77` | 85.7% | 75.0% | 100.0% | 9/11 |
| 2 | changed | `17d1fd74` | `b0d52490` | 85.7% | 100.0% | 100.0% | 10/11 |
| 3 | bad | `9884922b` | `e70cac2d` | 85.7% | 85.7% | 100.0% | 9/11 |

### Reading

- The deliberately bad prompt moves the metric it should: recall −71.4 pp (series B). Precision stays
  100% because a silent reviewer emits almost nothing on the `must_not_flag` ranges.
- "Flag every line" (series A) leaves recall untouched — a documented limit of same-file +
  overlapping-range matching: coverage is rewarded, not correctness of the explanation.
- The baseline itself moved between series (precision 75% → 100%, passed 9 → 10) with identical model,
  prompt version and dataset version: one trial per configuration is noisy. Treat ≤ 1-case swings
  (≈ 14 pp recall, ≈ 25 pp precision on this set) as noise; a real gate would need several trials.
- The "changed" prompt (one noisy style rule) did not measurably change the metrics on this set: the
  curated diffs contain no unused imports or naming nits for it to fire on.
