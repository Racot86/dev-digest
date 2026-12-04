# How a review run works (reviewer-core)

`reviewPullRequest(input)` in `src/review/run.ts` is the one entry point. It is
pure: no database, GitHub or filesystem. The only side effect is the LLM call
through the injected `LLMProvider`, which is why the whole pipeline is testable
with a stub provider.

## Steps

1. **Pick a mode** — `selectMode` (`src/review/run.ts:115`).
   `auto` (default) goes map-reduce only when the diff is larger than
   `DEFAULT_MAP_THRESHOLD_LINES` (400 changed lines) **and** touches more than one
   file; otherwise it is a single pass. `map-reduce` on a one-file diff still
   runs single-pass.
2. **Build the chunks** — single pass: one chunk with the whole diff;
   map-reduce: one chunk per file (`sliceDiff`).
3. **Assemble the prompt per chunk** — `assemblePrompt` (`src/prompt.ts`) puts the
   agent's system prompt plus the injection guard in the system message and wraps
   every untrusted part (diff, PR description, repo map) with `wrapUntrusted`.
   Optional slots (`skills`, `memory`, `specs`, `callers`) are left out when not
   passed.
4. **Call the model** — `llm.completeStructured` with the `Review` Zod schema.
   The OpenRouter provider (`src/llm/openrouter.ts`) repairs or re-asks on invalid
   JSON up to `maxRetries`.
5. **Reduce** — `reduceReviews` (`src/review/reduce.ts`) concatenates findings and
   takes the worst verdict across chunks.
6. **Ground** — `groundFindings` (`src/grounding.ts`) drops every finding whose
   file is not in the diff or whose line range touches no hunk. Kinds listed in
   `FULL_FILE_KINDS` only need the file to be in the diff. Dropped findings are
   returned in `outcome.dropped` with a reason and emitted as events.
7. **Score** — `scoreFromFindings` recomputes the score from the findings that
   survived grounding (100 − 35 per CRITICAL − 12 per WARNING − 3 per SUGGESTION,
   clamped to 0…100). The model's own `score` is ignored.

## What comes back (`ReviewOutcome`)

| Field | Meaning |
|---|---|
| `review` | verdict, summary, grounded findings, recomputed score |
| `grounding` | `"kept/total passed"` |
| `dropped` | findings removed by grounding, with reasons |
| `mode`, `chunks`, `assembly`, `raw` | what the run trace shows |
| `tokensIn`, `tokensOut` | summed over all LLM calls |
| `costUsd` | summed over all LLM calls; `null` if any call had no price |

## Cost

The engine never computes prices. Each `completeStructured` result carries
`costUsd`; the run adds them up (`src/review/run.ts:184`). If one chunk comes back
without a cost, the whole run's cost becomes `null` rather than a partial sum, so
a consumer can show "unknown" instead of a number that is too low. The OpenRouter
provider prefers the real `usage.cost` from the API and falls back to the injected
`estimateCost` (`src/llm/openrouter.ts:107`). A free model yields a real `0`,
which is not the same as `null`.

The server only stores this value (`agent_runs.cost_usd`) — see
`server/docs/review-run-flow.md`.

## Tests

`npm test` runs hermetic vitest units. `test/run.test.ts` imports the server's
mocks (`../../server/src/adapters/mocks.js`), so the server sources must be
present next to this package for the suite to run.
