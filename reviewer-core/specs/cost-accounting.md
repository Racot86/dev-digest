# Spec — cost accounting in a review run

## Why
The studio shows what each review run cost (PR list, Timeline, Trace drawer). The
engine is the only place that sees every LLM call of a run, so it owns the total.

## Rules
1. `ReviewOutcome.costUsd` is the sum of `costUsd` over every LLM call of the run
   (one call in single-pass, one per file in map-reduce).
2. If any call returns `costUsd: null`, the run's `costUsd` is `null`. A partial
   sum is never reported.
3. A real `0` (free model) stays `0`; it is not converted to `null`.
4. `tokensIn` / `tokensOut` are always summed, priced or not.
5. The engine does not know prices. Pricing belongs to the provider
   (`usage.cost` from the API, else the injected `estimateCost`).
6. A failed or cancelled run has no outcome; the caller stores `null`.

## Acceptance
- map-reduce over two files priced 0.002 and 0.003 → `costUsd` ≈ 0.005.
- same run with the second call unpriced → `costUsd` is `null`.
- single pass with cost 0 → `costUsd` is `0`.

Covered by `describe('costUsd accumulation')` in `test/run.test.ts`.
