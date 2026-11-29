# From a pull request to findings and cost (server)

## 1. A PR reaches the database
- `POST /repos` registers a repository and queues a clone into
  `server/clones/<owner>/<name>`; `repo-intel` indexes it afterwards.
- `GET /repos/:id/pulls` (`src/modules/pulls/routes.ts`) syncs the PR list from
  GitHub through Octokit when a token is configured and upserts rows into
  `pull_requests`. There are no webhooks: the web app polls this endpoint. Without
  a token the route still answers from what is already stored.
- `GET /pulls/:id` loads the PR detail and persists the changed files with their
  patches into `pr_files`.

## 2. A review run
`POST /pulls/:id/review` with `{ agentId }` or `{ all: true }` creates one
`agent_runs` row per agent and hands them to `ReviewRunExecutor`
(`src/modules/reviews/run-executor.ts`):

1. `loadDiff` (`src/modules/reviews/diff-loader.ts`) runs `git diff base...head`
   on the clone; if that yields nothing it rebuilds a diff from `pr_files`. If the
   PR detail was never loaded, `pr_files` is empty and the agent reviews an empty
   diff.
2. `reviewPullRequest` from `@devdigest/reviewer-core` does prompt → LLM →
   grounding → score (see `reviewer-core/docs/pipeline.md`). Progress events go to
   the run bus and from there to the client over SSE.
3. On success the executor writes a `reviews` row, its `findings` rows, and
   completes the run: duration, tokens, **`cost_usd`**, findings count, grounding,
   score. The run trace (`RunStats`) carries the same `cost_usd`.
4. A failed or cancelled run is completed with `costUsd: null` and an `error`.

## 3. Cost
`agent_runs.cost_usd` (`double precision`, nullable; migration `0010`) stores
`outcome.costUsd` exactly as the engine reports it. `null` means "not priced"
(failed run, provider without a price, or a run from before the column existed)
and the UI shows "—"; a real `0` shows "$0.00".

It is exposed in three places:
- `GET /pulls/:id/runs` → `RunSummary.cost_usd` (Timeline row).
- run trace → `RunStats.cost_usd` (Trace drawer, COST card).
- `GET /repos/:id/pulls` → `PrMeta.cost_usd` (PR list COST column).

## 4. PR list aggregates
The list computes three values on read, with a few `IN` queries and grouping in
JS — nothing is denormalised onto `pull_requests`. The grouping rules are pure
functions in `src/modules/pulls/aggregates.ts`:

| Column | Rule |
|---|---|
| SCORE | score of the newest review of the PR |
| FINDINGS | findings of the latest review of **each agent**; a re-run replaces that agent's earlier result, other agents keep counting |
| COST | sum of `cost_usd` over **all** successful (`status = 'done'`), priced runs of the PR, re-runs included |

`PrMeta.findings` carries the finding records themselves (not counts) so the list
can show the per-severity chips and the hover preview without another request.

## 5. Contracts
Request/response shapes are Zod schemas in `src/vendor/shared/contracts`. The
client has its own copy in `client/src/vendor/shared/contracts`; a field added to
one must be added to the other in the same change.
