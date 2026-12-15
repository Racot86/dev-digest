# Implementation Plan: Multi-Agent Review (L07 Feature A)

## Orchestrator decisions (binding — override anything below that conflicts)
1. **No new test files** from implementers (course workflow); the spec's test-file owned paths / AC "observable: test" notes are proven instead by existing suites, typecheck, throwaway scripts outside the repo, and the orchestrator's V/M checks.
2. Vendored-copy check = per touched file `diff` (pre-existing drift in `productionize.ts`/`trace.ts` comments is not A's concern).
3. `contracts/review-api.ts` is owned by A (T1) for the additive `multi_agent_run_id`.
4. Removing the unused `Conflict`, `ConflictTake`, `AgentColumnFinding` types is approved; Feature B has been told not to import them.
5. "Learned" state is page-local (no `learned` field on `FindingRecord`); a repeated Learn returns the existing row. The double-click race is accepted (button disabled while pending).
6. Empty-diff guard: group runs only (as planned). Applying it to single runs is a follow-up, not in this PR.
7. Columns grid `repeat(n, minmax(220px,1fr))` with horizontal scroll — approved.
8. AC-2 status codes 422 / 400 / 404 as planned, and the Configure screen caps selection at 6 with a hint — approved.

## Overview
A reviewer picks one PR and an explicit set of up to 6 agents. The agents run in parallel through the
existing `POST /pulls/:id/review` request and run executor. The result is persisted as one
`multi_agent_runs` group that owns its `agent_runs`. A new Multi-Agent page shows the agents side by
side (Columns and Tabs), with live per-agent status by polling, per-agent traces, and similar findings
grouped on read. It also shows where agents disagree. The PR page gets an entry action and a group
marker, and the finding action `learn` writes one `memory` row. Everything is sourced from the spec;
nothing here adds scope.

## Execution mode
multi-agent (parallel). Fixed by the orchestrator: 5 implementer tasks, non-overlapping Owned paths,
no test-writer. Implementers write **no new test files**. Each one self-verifies with the package's
existing tests plus typecheck, and updates an existing test only when a contract change breaks it. The
fix loop after review is capped at 2 iterations. T1 runs alone. After it, T2, T3, T4 and T5 run
concurrently.

## Spec
- Source: `specs/multi-agent-review.md` (Spec ID SPEC-2026-12-15-multi-agent-review)
- ACs covered: AC-1 … AC-45. Every AC is mapped in the coverage table below and in each task's
  Acceptance. AC-42 (measurement) is done by the orchestrator, not an implementer.
- Open-question defaults from the spec are adopted as written: max 6 agents; grouping thresholds;
  estimate over the last 10 `done` runs workspace-wide; enabled agents pre-checked on a fresh
  Configure; "Run all" does **not** create a group but becomes parallel; the PR-page entry is a
  "Multi-agent review…" action; polling at 3 s or less; doc path `docs/l07/multi-agent-measurements.md`;
  URL `/repos/<repoId>/multi-agent` with the run id in the query.

### AC coverage
| AC | Task(s) | AC | Task(s) | AC | Task(s) |
|---|---|---|---|---|---|
| 1 | T1, T2 | 16 | T5 | 31 | T3, T5 |
| 2 | T1, T2 | 17 | T3, T5 | 32 | T5 |
| 3 | T2 | 18 | T3, T5 | 33 | T5 |
| 4 | T2 | 19 | T5 | 34 | T3, T5 |
| 5 | T2 | 20 | T3, T5 | 35 | T5 |
| 6 | T2 | 21 | T5 | 36 | T5 |
| 7 | T5 | 22 | T3, T5 | 37 | T5 |
| 8 | T5 | 23 | T4, T5 | 38 | T5 |
| 9 | T5 | 24 | T5 | 39 | T4 |
| 10 | T5 | 25 | T5 | 40 | T1, T2, T4 |
| 11 | T5 | 26 | T3 | 41 | T3 |
| 12 | T3, T5 | 27 | T3 | 42 | orchestrator (§ Verification) |
| 13 | T3, T5 | 28 | T1, T3 | 43 | T3 |
| 14 | T5 | 29 | T3 | 44 | T5 |
| 15 | T5 | 30 | T3, T5 | 45 | T2, T4 |

## Technical recommendations
- **Do not promote `RunTraceDrawer` / `FindingCard` in this feature.** The spec allows moving the drawer
  to `client/src/components/RunTraceDrawer/**`. Moving it would make T5 wait for the PR-page task. T5
  instead imports both components, unchanged, through the `@/` alias:
  `@/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer` (default export, already has a
  `running` prop that picks the default tab, `RunTraceDrawer.tsx:19-45`) and `.../FindingCard`
  (`FindingCardEval`). Promote both to `src/components/` in a follow-up once the feature has merged.
- **Bounded concurrency = 6** (`MAX_PARALLEL_AGENTS` in `reviews/constants.ts`). This equals the
  request bound, so there is no cap below 6 (spec Non-functional). It also protects "Run all" when
  more than 6 agents are enabled.
- **AC-6 empty-diff guard is scoped to group runs** (spec wording). Applying it to every run is safer:
  today a single-agent run on an empty diff "approves" with score 100 (`server/INSIGHTS.md:13`).
  Recommended as a follow-up. It is not done here because existing fixtures may rely on the current
  behaviour.
- **AC-7 is done client-side.** The start mutation calls `GET /pulls/:id` (the exact call the PR page
  makes, `server/src/modules/pulls/routes.ts:206-262`) and then posts the review. This avoids a new
  cross-module edge from `reviews` into `pulls`.
- **Learn "Learned" state is session-local.** `FindingRecord` has no learned flag. A persisted state
  would need a contract field and a lookup into `memory` on every findings read. See Risks and the
  final report.
- **Column order = request order** is encoded with explicit `ran_at = base + i ms` inside the one
  creation transaction. Inside a transaction `now()` is identical for every row, so `defaultNow()`
  alone cannot order the columns.

## Affected modules & contracts
- `server/src/modules/reviews` — `agentIds` request form, group creation, parallel executor, empty-diff
  guard, `multi_agent_run_id` on the run history, the `learn` action writing `memory`.
- `server/src/modules/multi-agent` (new) — list, detail and estimate reads; pure grouping,
  disagreement and status derivation.
- `server/src/db/schema/runs.ts` + one generated migration (`0016_*`) — `agent_runs.multi_agent_run_id`
  (nullable FK, `on delete set null`) + index.
- `client/src/app/repos/[repoId]/multi-agent/**` (new page), `client/src/lib/hooks/multi-agent.ts`
  (new), `client/messages/en/runs.json`, `client/src/vendor/ui/nav.ts` (one item).
- `client/src/app/repos/[repoId]/pulls/[number]/**` — "Multi-agent review…" action, run-history group
  marker, Learn button.
- **Contracts (both vendored copies, identical, T1 only):**
  - `contracts/platform.ts` `RunRequest` — add `agentIds?: string[]` (uuid, min 1, max 6).
  - `contracts/review-api.ts` `ReviewRunResponse` — add `multi_agent_run_id: string | null`.
    **Callout:** this file is not in the spec's shared-file owner table. The change is additive.
  - `contracts/trace.ts` `RunSummary` — add `multi_agent_run_id: string | null` (required, nullable).
  - `contracts/observability.ts` — **breaking edit of unused contracts.** It evolves `MultiAgentRun`
    and `AgentColumn` and replaces `Conflict`, `ConflictTake` and `AgentColumnFinding` with
    `FindingGroup`, `FindingGroupMember` and `GroupTake`. It adds `MultiAgentRunStatus`,
    `MultiAgentRunListItem` and `AgentRunEstimate`. A grep of `server/src`, `client/src` and
    `server/test` finds zero consumers outside the vendored files. Feature B "reads only" this file.

## Architecture changes
- **Transport:** `server/src/modules/reviews/routes.ts`. The review route passes `agentIds` and returns
  `multi_agent_run_id`. `learn` is added to `FINDING_ACTIONS`.
- **Transport:** `server/src/modules/multi-agent/routes.ts` (new):
  - `GET /repos/:id/multi-agent-runs` → `MultiAgentRunListItem[]` (max 10, newest first)
  - `GET /multi-agent-runs/:id` → `MultiAgentRun` (404 if not in the workspace)
  - `GET /multi-agent/estimates` → `AgentRunEstimate[]`

  It is registered with one line in `server/src/modules/index.ts`. The estimates route stays off
  `/agents/*` to avoid the `/agents/:id` uuid param route.
- **Application:** `reviews/service.ts` (target resolution and validation, group creation),
  `reviews/run-executor.ts` (parallel pool, empty-diff guard), `reviews/findings.ts` (learn),
  `multi-agent/service.ts` (assemble detail, list and estimates).
- **Domain (pure, no I/O):** `multi-agent/grouping.ts` (`groupFindings`, `buildTakes`),
  `multi-agent/helpers.ts` (`deriveStatus`, `toFindingRecord`, totals).
- **Infrastructure:** `reviews/repository/run.repo.ts` (`createMultiAgentRunWithRuns` transaction, run
  history field), `reviews/repository/memory.repo.ts` (new), `multi-agent/repository.ts` (new). These
  are the only files that touch `db/schema`.
- **Client (RSC boundary):** `multi-agent/page.tsx` is a thin route entry. All interactive views are
  `"use client"` under `_components/`. Server state lives in TanStack Query in
  `lib/hooks/multi-agent.ts`.

```mermaid
flowchart LR
  T1[T1 contracts + schema + migration] --> T2[T2 reviews: request, parallel executor, learn]
  T1 --> T3[T3 multi-agent module: reads + grouping]
  T1 --> T4[T4 PR page: entry, marker, Learn button]
  T1 --> T5[T5 Multi-Agent page + hooks + nav]
  T2 -.runtime only.-> V[Verification V1-V12 + manual UI]
  T3 -.runtime only.-> V
  T4 -.runtime only.-> V
  T5 -.runtime only.-> V
```

## Shared conventions (all tasks)
- **URL scheme** (T4 and T5 both rely on it):
  - `/repos/<repoId>/multi-agent` → latest run, or Configure when none exists
  - `?run=<multiAgentRunId>` → that run's results
  - `?view=configure&pr=<prId>[&agents=<id,id>]` → Configure, prefilled
- **Query keys:** `["multi-agent-runs", repoId]`, `["multi-agent-run", id]`,
  `["multi-agent-estimates"]`. T4 invalidates the `["multi-agent-run"]` prefix after a finding action.
  T5 owns the hooks.
- **Status vocabulary:**
  - agent run: `running | done | failed | cancelled`
  - group: `running | done | partial | failed` (AC-41)
- **Runtime isolation (binding):**
  - DB `devdigest_review`, API on port 3102, web on port 3103.
  - Never `./scripts/dev.sh`.
  - Implementers do **not** start long-running servers. Runtime checks V1–V12 are run once by the
    orchestrator after all tasks land, because parallel implementers would collide on 3102/3103.

## Phased tasks

### Phase 1 — Foundation (runs alone)

- **T1 — Contracts, schema column, generated migration**
  - **Action:**
    1. Edit the four contract files **identically** in `server/src/vendor/shared/contracts/` and
       `client/src/vendor/shared/contracts/`:
       - `platform.ts` `RunRequest`: add `agentIds: z.array(z.string().uuid()).min(1).max(6).optional()`.
         Keep it a plain `z.object`: no `.refine`, because duplicate and mutual-exclusion checks belong
         to T2's service.
       - `review-api.ts` `ReviewRunResponse`: add `multi_agent_run_id: z.string().nullable()`.
       - `trace.ts` `RunSummary`: add `multi_agent_run_id: z.string().nullable()`.
       - `observability.ts`:
         - `AgentColumn`:
           - `agent_id` becomes nullable; `status` gains `cancelled`.
           - Add `error`, `tokens_in`, `tokens_out` and `grounding`, all nullable.
           - `findings: z.array(FindingRecord)`, with `FindingRecord` imported from `./review-api.js`.
         - New `FindingGroupMember`: `{finding_id, run_id, agent_id|null, agent_name, title, severity,
           start_line, end_line, rationale}`.
         - New `GroupTake`: `{run_id, agent_id|null, agent_name, verdict: Severity|'ignored', note}`.
         - New `FindingGroup`: `{key, file, start_line, end_line, title, severity, members, takes,
           is_conflict}`.
         - New `MultiAgentRunStatus` enum.
         - `MultiAgentRun`:
           - Add `pr_title` (nullable), `repo_id` and `status`.
           - `total_duration_ms` becomes nullable.
           - `groups` replaces `conflicts`.
         - New `MultiAgentRunListItem`: `{id, pr_id, pr_number, pr_title, ran_at, agent_count,
           status}`.
         - New `AgentRunEstimate`: `{agent_id, samples (int 0..10), avg_duration_ms (int|null),
           avg_cost_usd (number|null)}`.
         - Remove the now-unused `Conflict`, `ConflictTake` and `AgentColumnFinding`.
         - Update the header comment (routes listed above).
    2. `server/src/db/schema/runs.ts`:
       - Add `multiAgentRunId: uuid('multi_agent_run_id').references(() => multiAgentRuns.id, { onDelete: 'set null' })`
         to `agentRuns`.
       - Add the table's extra-config `index('agent_runs_multi_agent_run_idx').on(t.multiAgentRunId)`.
         Postgres does not auto-index FK columns; follow the object style in `knowledge.ts:28`.
    3. `cd server && pnpm db:generate`. This produces exactly one new `0016_*.sql` plus
       `meta/0016_snapshot.json` and a `_journal.json` entry. Never hand-edit them.
    4. Fix only the compile breaks this causes:
       - `server/src/modules/reviews/repository/run.repo.ts:51-68`: map
         `multi_agent_run_id: run.multiAgentRunId` in `listRunsForPull`.
       - `client/.../RunHistory/RunHistory.test.tsx:16-36`: add `multi_agent_run_id: null` to the
         `run()` fixture.
  - **Module:** server + client (contracts) · **Type:** backend
  - **Skills to use:** zod, drizzle-orm-patterns, postgresql-table-design, typescript-expert,
    onion-architecture
  - **Owned paths:**
    - `server/src/vendor/shared/contracts/{platform,review-api,trace,observability}.ts`
    - `client/src/vendor/shared/contracts/{platform,review-api,trace,observability}.ts`
    - `server/src/db/schema/runs.ts`
    - `server/src/db/migrations/0016_*.sql`, `server/src/db/migrations/meta/0016_snapshot.json`,
      `server/src/db/migrations/meta/_journal.json`
    - `server/src/modules/reviews/repository/run.repo.ts` (the one mapping line only; T2 owns the
      file afterwards)
    - `client/src/app/repos/[repoId]/pulls/[number]/_components/RunHistory/RunHistory.test.tsx`
      (fixture line only)
  - **Depends-on:** none
  - **Risk:** medium (shared contracts, migration journal also touched by Feature B)
  - **Known gotchas:**
    - The vendored copies **already differ** on `main` (`productionize.ts:36`, comment hunk in
      `trace.ts:44-47`). `diff -r` is not clean today, so verify per file (see Acceptance). Do not
      "fix" `productionize.ts`: it is Feature B's file.
    - Client code must import only **types** from `@devdigest/shared` (`client/INSIGHTS.md:58`). The
      contracts stay pure Zod.
    - `agentRuns` is declared before `multiAgentRuns` in `runs.ts:8` and `:44`. The arrow reference
      `() => multiAgentRuns.id` is lazy, so it is fine. Do not reorder the tables, because that would
      churn the snapshot.
    - Required-field additions break inline fixtures (`server/INSIGHTS.md`, Recurring Errors,
      `contracts.test.ts:160`). Today `RunSummary` is only built in `run.repo.ts:51` and
      `RunHistory.test.tsx:16`.
    - Migration merge order: A merges first. Feature B regenerates its migration after rebasing. Never
      hand-merge `_journal.json`.
  - **Acceptance:** AC-1 and AC-2 (contract shape), AC-28 (member shape), AC-40 (field).
    ```bash
    cd server && pnpm typecheck && pnpm test            # testcontainers applies 0016 too
    cd client && pnpm typecheck && pnpm test
    for f in platform review-api observability; do diff server/src/vendor/shared/contracts/$f.ts client/src/vendor/shared/contracts/$f.ts && echo "$f identical"; done
    diff server/src/vendor/shared/contracts/trace.ts client/src/vendor/shared/contracts/trace.ts   # only the pre-existing comment hunk (44-47)
    git status --short server/src/db/migrations           # exactly one new 0016_*.sql + 0016_snapshot.json + _journal.json
    DATABASE_URL=postgres://devdigest:devdigest@localhost:5432/devdigest_review pnpm db:migrate
    docker exec devdigest-postgres psql -U devdigest -d devdigest_review -c '\d agent_runs' | grep -E 'multi_agent_run_id|agent_runs_multi_agent_run_idx|ON DELETE SET NULL'
    ```

### Phase 2 — Parallel build (T2, T3, T4, T5 run concurrently after T1)

- **T2 — Reviews module: list-of-agents request, group creation, parallel executor, learn**
  - **Action:**
    1. `routes.ts:32-43`:
       - Pass `body.agentIds` through to `resolveTargets`.
       - Return `{ pr_id, runs, reviews, multi_agent_run_id }` (`null` for the `agentId` and `all`
         forms).
       - `routes.ts:18`: `FINDING_ACTIONS = ['accept','dismiss','learn']`.
    2. `service.ts:46-57` `resolveTargets`, which accepts `agentIds`:
       - If `agentIds` is combined with `agentId` or `all` → `AppError('invalid_run_request', …, 400)`.
       - Duplicates → 400.
       - Look up every id with `agentsRepo.getById(workspaceId, id)` **before any insert**. Any id
         that is missing → `NotFoundError` (404).
       - Disabled agents are allowed.
       - An empty list or more than 6 ids is already rejected by the Zod parse with a 422.
       - Return the targets in request order plus `group: boolean`.
    3. `service.ts:103-138` `runReview`. When `group` is true, call
       `repo.createMultiAgentRunWithRuns({workspaceId, prId, targets})`. It creates:
       - one `multi_agent_runs` row;
       - N `agent_runs` rows with `status 'running'`, linked by `multiAgentRunId`, with
         `ranAt = new Date(base + i)` to keep request order;
       - all of it in **one** `db.transaction`.

       Otherwise keep the existing per-agent `createAgentRun` path. In both cases respond before
       execution, then call `executeRuns(..., { failOnEmptyDiff: group })` fire-and-forget as today.
    4. `run-executor.ts:157-184`: replace the sequential `for` with a bounded pool
       (`MAX_PARALLEL_AGENTS = 6` in `constants.ts`). Use either `p-queue` (already a dependency in
       `server/package.json`) or a small worker pool. Each job keeps its own try/catch (the current
       loop body), so one agent's rejection never stops the others. Await all jobs.
    5. `run-executor.ts:109`: if `opts.failOnEmptyDiff && diff.files.length === 0`, call
       `failAll('PR diff is empty or unavailable — open the PR once (or sync its files) and retry')`
       and return before the intent and agents.
    6. Learn (AC-45):
       - New `repository/memory.repo.ts` with `findLearningForFinding(db, workspaceId, findingId)`.
         It selects from `memory` where `workspace_id = ?` and `kind = 'learning'` and
         `sources->>'finding_id' = ?`, limit 1.
       - Also `insertLearning(db, values)`.
       - Add wrapper methods in `repository.ts`.
       - In `findings.ts`, add a `case 'learn'`. Return the existing row when there is one.
         Otherwise insert:
         - `workspace_id` = `ctx.pull.workspaceId`, `repo_id` = `ctx.pull.repoId`;
         - `scope='repo'`, `kind='learning'`;
         - `content` = `` `${title}\n\n${rationale}`.trim().slice(0, 2000) ``;
         - `confidence` = `finding.confidence`;
         - `sources` = `{ finding_id, agent_run_id: review.runId ?? null, file, start_line }`;
         - `embedding: null`.

         Respond `{ finding, memoryId }`; the client hook is already typed this way, see
         `client/src/lib/hooks/reviews.ts:168`.
  - **Module:** server · **Type:** backend
  - **Skills to use:** onion-architecture, fastify-best-practices, drizzle-orm-patterns, zod,
    typescript-expert, security
  - **Owned paths:** `server/src/modules/reviews/**` (`routes.ts`, `service.ts`, `run-executor.ts`,
    `constants.ts`, `findings.ts`, `repository.ts`, `repository/run.repo.ts`,
    `repository/memory.repo.ts` (new))
  - **Depends-on:** T1
  - **Risk:** high (executor concurrency touches every review run)
  - **Known gotchas:**
    - `runOneAgent` **rethrows** after persisting the failure (`run-executor.ts:439`). In the pool,
      every job must catch exactly like the loop at `:175-183`, or a `Promise.all` rejects early and
      the remaining runs are never awaited.
    - `RunLogger` is immutable and `forRun` returns a new instance (`platform/run-logger.ts:45`), so
      sharing `runLog` across concurrent agents is safe. `markReviewed` (`:345`) is an idempotent
      update.
    - `completeAgentRun` values are declared twice, in `repository.ts:151` and `run.repo.ts:142`
      (`server/INSIGHTS.md`, Codebase Patterns). The same applies to the new `createAgentRun`-style
      signatures: change both.
    - The empty diff is not treated as a failure today; the model approves it with score 100
      (`server/INSIGHTS.md:13`, `diff-loader.ts:29`). Guard only group runs (AC-6 scope).
    - `findings.ts:31` keeps answering 400 for `reply`.
    - The workspace check is `ctx.pull.workspaceId` (`findings.ts:18`); keep it before the learn
      insert.
    - `reviews.runId` has no FK to `agent_runs` (`run.repo.ts:72-76`), so `review.runId` can be null
      on old rows.
    - `memory.kind` and `memory.scope` are text enums (`db/schema/knowledge.ts:16-19`).
    - Per-route rate limits are skipped under `NODE_ENV=test` (`server/INSIGHTS.md`, Tool & Library
      Notes, `src/app.ts:109`). The 10/min limit at `routes.ts:29` stays unchanged.
    - Existing regression nets: `test/reviews.it.test.ts:292` (run all → now parallel),
      `:235` (accept/dismiss), `:266` (SSE replay). They must stay green unchanged.
    - Do not import `modules/multi-agent/*` (no cross-module edge). T3 reads the rows T2 writes.
  - **Acceptance:** AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-40 (server), AC-45 (server).
    ```bash
    cd server && pnpm typecheck && pnpm test   # incl. reviews.it.test.ts with Docker; all green
    ```
    Runtime checks after all tasks land: V1, V2, V3, V4, V5, V11, V12 (§ Verification).

- **T3 — Multi-agent module: list, detail, estimates, grouping, status derivation**
  - **Action:** Create `server/src/modules/multi-agent/` with these files:
    - `routes.ts` — the three GET routes above. Use `IdParams` for `:id`. Workspace comes from
      `getContext`. Responses are typed with the T1 contracts.
    - `service.ts` (`MultiAgentService`):
      - `list(workspaceId, repoId)`:
        - join `multi_agent_runs` with `pull_requests` (`repo_id = :id`, `workspace_id = ws`);
        - newest first, limit 10;
        - batch-load the linked agent runs with `inArray`;
        - drop groups with 0 runs;
        - `agent_count` and `status` via `deriveStatus`.
      - `detail(workspaceId, id)`:
        - 404 (`NotFoundError`) unless the row's `workspace_id` matches (AC-43);
        - columns = linked `agent_runs` ordered by `ran_at asc, id asc`;
        - per column, join the review with `reviews.run_id = agent_runs.id` (verdict, summary,
          score);
        - findings via `findings.review_id` → `FindingRecord`;
        - `agent_name` = `agents.name`, else `run_traces.trace->'config'->>'agent'` (sql expression,
          not the whole jsonb), else `"Deleted agent"`;
        - totals: `total_duration_ms` = max of non-null `duration_ms`; `total_cost_usd` = sum of
          non-null `cost_usd`, null when none is priced (AC-17);
        - `groups = groupFindings(columns)`.
      - `estimates(workspaceId)`:
        - one query over `agent_runs` for `status='done'` and `agent_id` not null in the workspace;
        - `row_number() over (partition by agent_id order by ran_at desc) <= 10`;
        - `avg(duration_ms)` rounded;
        - `avg(cost_usd)` over the non-null ones, null if none;
        - `samples` = count;
        - left-join every workspace agent so agents without history return `samples 0` and nulls
          (AC-13).
    - `repository.ts` — all queries (the only file importing `db/schema` and `drizzle-orm`).
    - `grouping.ts` (pure) — `groupFindings(columns)`:
      - Flatten findings with run attribution.
      - Sort by `(file, start_line, end_line, finding id)`.
      - Union-find **within a file**: link a and b when
        `max(a.start,b.start) - min(a.end,b.end) <= 3` (overlap or at most 3 lines apart) **and**
        (`jaccard(norm(a.title), norm(b.title)) >= 0.5` **or** `a.category === b.category`).
      - `norm` = lowercase → replace runs of non `[a-z0-9]` with a space → split → drop tokens of
        length 2 or less → Set. An empty union gives 0. This is a fixed regex, never built from
        input.
      - Per group:
        - `members` keep each original finding (id, title, severity, lines, rationale, agent);
        - `title`/`severity` come from the highest-severity member; rank CRITICAL > WARNING >
          SUGGESTION, tie → smallest start line, then id;
        - `start_line` = min, `end_line` = max;
        - `key` = sha1 of the sorted member ids, first 16 hex chars;
        - `takes` = one per column with `status === 'done'`, in column order: verdict = highest
          member severity of that run, else `'ignored'`; note = that member's title, else `''`;
        - `is_conflict` = any take `'ignored'` **or** more than one distinct member severity.
      - Order the output by file, then smallest start line, then key.
    - `helpers.ts` — `deriveStatus(statuses)` (AC-41: any `running` → running; all `done` → done;
      at least one `done` and the rest failed/cancelled → partial; else failed, including the empty
      list), `toFindingRecord(row)` (own mapper), `severityRank`.

    Register `multiAgent` with one import and one entry in `server/src/modules/index.ts:33-50`.
  - **Module:** server · **Type:** backend
  - **Skills to use:** onion-architecture, fastify-best-practices, drizzle-orm-patterns,
    postgresql-table-design, zod, typescript-expert, security
  - **Owned paths:** `server/src/modules/multi-agent/**` (new), `server/src/modules/index.ts` (one
    registration line)
  - **Depends-on:** T1
  - **Risk:** medium
  - **Known gotchas:**
    - Do **not** import `reviews/helpers.ts#findingRowToDto` (`reviews/helpers.ts:34`). A cross-module
      import is tracked drift (onion skill: `pulls/routes.ts → reviews/helpers.ts`). Write the small
      `toFindingRecord` in `multi-agent/helpers.ts` instead. `evidence: null` and
      `kind ?? 'finding'` mirror lines 46-48.
    - Severity has 3 levels in the contract (`contracts/findings.ts:11`).
    - `agent_runs.agent_id` and `pr_id` are `set null` on delete (`db/schema/runs.ts:13-14`), so the
      agent can be gone. `multi_agent_runs.pr_id` cascades (`:49-51`).
    - `agent_runs.status` is nullable text. The boot reaper turns `running` into `failed`
      (`run.repo.ts:105`), and the derivation handles it.
    - Cost: null is not 0 (`runs.ts:21-23`). Never coerce null to 0 in totals or averages.
    - Keep `trace` jsonb out of the detail select (it can be large). Select only `config->>'agent'`.
    - Grouping must never throw on odd input (no findings, `end_line < start_line`). The columns must
      still render (spec failure contract).
    - Fastify param-vs-static route clash: see `server/INSIGHTS.md` 2026-06-18 (skills import). That
      is why estimates live at `/multi-agent/estimates`, not `/agents/...`.
    - Untrusted titles are only tokenised; no `RegExp(title)` (spec, Untrusted inputs).
  - **Acceptance:** AC-12 and AC-13 (endpoint), AC-17, AC-18, AC-20, AC-22 (payload), AC-26, AC-27,
    AC-28, AC-29, AC-30 (takes), AC-31, AC-34 (endpoint), AC-41, AC-43.
    ```bash
    cd server && pnpm typecheck && pnpm test
    # Pure-logic self-check WITHOUT adding a test file: write a throwaway script in your session
    # scratchpad (outside the repo) that imports ./src/modules/multi-agent/grouping.ts and helpers.ts,
    # run it with `pnpm exec tsx <scratchpad>/grouping-check.ts`, and confirm:
    #  - same file, same line, different wording, same category → 1 group (AC-26)
    #  - 3 lines apart → grouped; 4 lines apart → not; different file → never (AC-26)
    #  - A 10-12, B 14-15, C 18 with similar titles → 1 transitive group (AC-26)
    #  - shuffled input → deep-equal output (AC-27)
    #  - 3-member group → title of the CRITICAL member, all members keep id/agent (AC-28)
    #  - 3 done runs, 2 flagged → 1 'ignored' take, is_conflict true; failed run → no take (AC-30/31)
    #  - deriveStatus table: [running,done]→running, [done,done]→done, [done,failed]→partial,
    #    [failed,cancelled]→failed, []→failed (AC-41)
    ```
    Runtime checks after all tasks land: V7, V8, V9, V10.

- **T4 — PR page: "Multi-agent review…" action, group marker, Learn button**
  - **Action:**
    1. `RunReviewDropdown.tsx:63-82`: add the item "Multi-agent review…" (icon `Users`). It navigates
       to `/repos/${repoId}/multi-agent?view=configure&pr=${prId}`, with `repoId` from
       `useParams<{repoId:string}>()` (AC-39).
    2. `RunHistory.tsx`, at the agent-name row `:195`: when `r.multi_agent_run_id` is set, render a
       small text marker "Multi-agent run" as a link to `/repos/${repoId}/multi-agent?run=${id}`
       (AC-40).
    3. `FindingCard.tsx`:
       - Widen `onAction` to `(action, reply?) => void | Promise<unknown>` (`:44`).
       - In the actions row (`:105-135`), add a **Learn** button (`t("finding.learn")`, icon
         `Sparkles` or another verified icon). It awaits `onAction("learn")` and on success sets local
         `learned` state.
       - The button then reads "Learned" and is disabled.
       - On rejection it stays "Learn"; the global mutation toast (`lib/providers.tsx:42`) reports
         the error.
    4. `FindingsPanel.tsx:121` and `DiffTab.tsx:107`: for `act === 'learn'` call
       `action.mutateAsync(...)` and return the promise. Keep `mutate` for accept/dismiss.
    5. `lib/hooks/reviews.ts:172-175` `useFindingAction.onSuccess`: also call
       `qc.invalidateQueries({ queryKey: ["multi-agent-run"] })` (AC-23 cross-page).
    6. `messages/en/prReview.json`: add `finding.learned`, `runReview.multiAgent`
       ("Multi-agent review…") and `runHistory.multiAgentMarker` ("Multi-agent run"). Use the
       existing key style.
  - **Module:** client · **Type:** ui
  - **Skills to use:** frontend-architecture, next-best-practices, react-best-practices,
    typescript-expert, react-testing-library (only to keep existing tests green)
  - **Owned paths:** `client/src/app/repos/[repoId]/pulls/[number]/**` (except
    `RunHistory/RunHistory.test.tsx`, already handled by T1), `client/src/lib/hooks/reviews.ts`,
    `client/messages/en/prReview.json`
  - **Depends-on:** T1
  - **Risk:** low
  - **Known gotchas:**
    - Only import types from `@devdigest/shared` (`client/INSIGHTS.md:58`). A runtime import passes
      tests but breaks `next build`.
    - Verify icon names in `client/src/vendor/ui/icons.tsx` (`Users` at `:54`). A wrong name renders
      nothing (`client/INSIGHTS.md:30`).
    - The `FindingCard` style object must not mix `borderColor` with side longhands
      (`client/INSIGHTS.md:59`).
    - A missing i18n key renders the raw key; there is no error (`client/INSIGHTS.md:35`).
    - Vitest cannot filter on bracketed paths. Use `pnpm vitest run RunHistory FindingCard RunReviewDropdown FindingsPanel`
      (`client/INSIGHTS.md:50`).
    - The `onAction` type is widened, not changed. T5 passes a promise-returning handler that
      typechecks against both the old and the new signature, so T4 and T5 can run concurrently.
    - Do not move `RunTraceDrawer`/`FindingCard`: T5 imports them from these exact paths.
  - **Acceptance:** AC-23 (cross-page invalidation), AC-39, AC-40 (UI), AC-45 (UI: Learn → Learned).
    ```bash
    cd client && pnpm typecheck && pnpm test && pnpm build
    ```
    Manual checks M9 and M10 (§ Verification).

- **T5 — Multi-Agent page, hooks, sidebar entry**
  - **Action:**
    1. `client/src/lib/hooks/multi-agent.ts` (new, `"use client"`):
       - `useMultiAgentRuns(repoId)`.
       - `useMultiAgentRun(id)`, with
         `refetchInterval: q => q.state.data?.columns.some(c => c.status === 'running') ? 2000 : false`
         (AC-19; stops at terminal) and `retry` off on 404.
       - `useAgentRunEstimates()`.
       - `useStartMultiAgentRun()`. Its mutationFn first awaits `api.get('/pulls/'+prId)` (AC-7),
         then `api.post<ReviewRunResponse>('/pulls/'+prId+'/review', {agentIds})`. On success it
         invalidates `["multi-agent-runs", repoId]`.
    2. Route `client/src/app/repos/[repoId]/multi-agent/page.tsx`: a thin entry rendering
       `<MultiAgentView/>` inside `AppShell`, following `pulls/page.tsx:15`.
    3. `_components/MultiAgentView/`: the URL-driven state machine (`useSearchParams`):
       - `view=configure` → `<ConfigureRun>` prefilled from `pr` and `agents`;
       - `run=<id>` → `<RunResults id>`, or the "Run not found" EmptyState with "Start new review"
         on a 404 (AC-37, AC-44);
       - neither → the latest from `useMultiAgentRuns` (AC-34), or `<ConfigureRun>` when the list is
         empty (AC-35).
    4. `_components/ConfigureRun/`:
       - Title "Run a Multi-Agent Review" and its subtitle.
       - Step 1 "Pull request": `Dropdown` of `usePulls(repoId)` items `#<number> · <title>`; with no
         PRs, show a hint to sync PRs.
       - Step 2 "Agents to run":
         - Agent cards are `<button role="checkbox" aria-checked>` showing name, description, model,
           and the per-agent estimate `"<s>s · <cost>"` or "no history".
         - "Select all" / "Clear all".
         - Fresh configure: enabled agents pre-checked. Disabled agents carry a "disabled" hint and
           are still selectable.
         - Selection is capped at 6, with the hint "Up to 6 agents per run".
       - Empty states:
         - no PR → "Pick a pull request first" in place of the list (AC-9);
         - no agents → EmptyState "Enable agents to run reviews" plus "Go to Agents" → `/agents`
           (AC-10).
       - Primary button labels: "Select agents" (disabled) / "Run 1 agent" /
         "Run multi-agent review (N)". Disabled while pending (AC-11).
       - Estimate line from pure `formatEstimate(selected, estimates)`:
         - T = max known `avg_duration_ms`, C = sum of known `avg_cost_usd` via `formatCost`;
         - full: `≈ {T}s · {C} · parallel fan-out`;
         - partial: `≈ {T}s · {C}+ · {n} agent(s) without history` (AC-12, AC-13).
       - On submit: start → `router.push('?run=<multi_agent_run_id>')` (no reload, AC-15). On error,
         keep the selection and show `error.message` inline (AC-16).
    5. `_components/RunResults/`:
       - **Header:**
         - "Configure run" button → `?view=configure&pr=<pr_id>&agents=<column agent ids>`; the same
           for "Start new review" (AC-36);
         - title "Multi-Agent Review", "`N` agents · parallel";
         - "Recent runs" `Dropdown` (≤10 items: `#n · title — time · N agents · status`, AC-34);
         - Columns/Tabs segmented switch made of real buttons with `aria-pressed`.
       - **Meta row:** `#number title`, then `N agents · parallel · {max duration}s total · {total cost|—}`
         (AC-17).
       - **Columns:** `gridTemplateColumns: repeat(N, minmax(220px, 1fr))`, `overflowX: auto`
         (AC-25). Each column shows:
         - name, text status label, duration, cost (`formatCost`), `CircularScore` (hidden when
           null);
         - findings mini-list (severity text/icon + title + `file:line`), or "No findings.";
         - the failure reason when `failed` (AC-20);
         - footer "View trace" + findings count (AC-18).
       - **Tabs:**
         - one tab per agent (name + score);
         - detail card: summary, duration·cost, "View trace";
         - findings as `FindingCardEval` with `agentId = column.agent_id` (null → no eval button,
           AC-24);
         - `onAction = (a) => action.mutateAsync({findingId, action: a, prId}).then(() => refetch())`
           (AC-22, AC-23).
       - **"View trace":** opens `RunTraceDrawer` (default export) with `runId`, `agentName`,
         `prNumber`, `findings`, `running = column.status === 'running'` (AC-21).
       - **The drawer** is the only SSE consumer on the page (Non-functional ≤1 SSE). Never call
         `useRunEvents` for columns.
    6. `_components/Disagreements/`:
       - SectionLabel "Where agents disagree".
       - Right side: `<label>` "Show only conflicts" wrapping `Toggle`, default off.
       - Filter:
         - toggle on → `g.is_conflict`;
         - toggle off → `members span ≥2 distinct run_ids || g.is_conflict`.
       - Each group: `file:line` + title, plus a grid of takes. A take shows the severity text in
         uppercase, or "did not flag", and the note (AC-30, AC-32).
       - Empty filtered list → "No conflicts — the agents agree on every flagged location." (AC-33).
       - Rendered below Columns and below Tabs, as in the design.
    7. `helpers.ts` (pure: `formatEstimate`, `statusLabelKey`, `configureHref`, `spansAgents`),
       `constants.ts` (`POLL_MS = 2000`, `COLUMN_MIN_WIDTH = 220`, `MAX_AGENTS = 6`, an agent colour
       palette by column index, a local `SEVERITY_ORDER` typed against the `Severity` type),
       `styles.ts` (inline style objects, project convention).
    8. `client/messages/en/runs.json`: update the stale `page.*` copy:
       - `meta` drops "fan-out via p-queue";
       - `noAgents.body` / `noRun` no longer say "every enabled agent".

       Add keys for Configure (`configure.*`), status labels, estimate strings, `notFound.*`,
       `startNew`, `configureRun`, `recentRuns`, `maxAgents`. `conflicts.*` and `column.*` already
       exist.
    9. `client/src/vendor/ui/nav.ts:24-27`: append one WORKSPACE item
       `{ key: "multi-agent", label: "Multi-Agent Review", icon: "Users", href: "/repos/:repoId/multi-agent" }`.
       No `gKey`, no reordering (AC-38). `activeKeyFor` already maps `/multi-agent`
       (`app-shell/helpers.ts:28`).
  - **Module:** client · **Type:** ui
  - **Skills to use:** frontend-architecture, next-best-practices, react-best-practices,
    typescript-expert, security (render model text only through the existing components),
    react-testing-library (only to keep existing tests green)
  - **Owned paths:** `client/src/app/repos/[repoId]/multi-agent/**` (new),
    `client/src/lib/hooks/multi-agent.ts` (new), `client/messages/en/runs.json`,
    `client/src/vendor/ui/nav.ts` (one item)
  - **Depends-on:** T1. It imports T4-path components read-only; their current props are compatible.
  - **Risk:** medium (largest task, design fidelity)
  - **Known gotchas:**
    - Types only from `@devdigest/shared` (`client/INSIGHTS.md:58`). Severity ordering is a local
      constant; never `Severity.options`.
    - Money: always `formatCost` (`client/src/lib/cost.ts:14`, `client/INSIGHTS.md:25`), never
      `toFixed(2)` as the design does (`screen_multiagent.jsx:17,104,147`). Null renders "—".
    - The vendored `Toggle` has no accessible name (`vendor/ui/primitives/Toggle.tsx:3-15`,
      `client/INSIGHTS.md:47`). Wrap it in a `<label>` with the text (a `button` is labelable). The
      vendored UI is not edited beyond `nav.ts`.
    - Design grid bug: `repeat(min(n,5), …)` wraps the 6th agent to a new row instead of scrolling
      (`screen_multiagent.jsx:54-56`). Use `repeat(n, minmax(220px,1fr))` + `overflowX: auto`.
    - `useRunEvents` opens one `EventSource` per run id (`lib/hooks/reviews.ts:183-228`). The page
      must stay at one SSE connection or fewer, so columns poll.
    - `RunTraceDrawer` is a **default** export and picks the tab from `running`
      (`RunTraceDrawer.tsx:36-45`). `FindingCardEval` resolves the eval action itself
      (`FindingCard/FindingCardEval.tsx:17`, `useEvalAction.ts:14`).
    - AC-7: a never-opened PR has no `pr_files`, and the diff would be empty
      (`server/INSIGHTS.md:13`). The prefetch `GET /pulls/:id` is mandatory before the POST.
    - Icon names: `Users`, `Cpu`, `Activity`, `Code` and `Settings` exist
      (`vendor/ui/icons.tsx:54-75`). Verify any other name.
    - A missing i18n key renders the raw key (`client/INSIGHTS.md:35`). All namespaces load globally
      (`src/i18n/request.ts:16-25`).
    - `useSearchParams` on a dynamic route needs no extra Suspense here (same pattern as
      `pulls/page.tsx:28`). Keep it inside the client component.
  - **Acceptance:** AC-7, AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, AC-14, AC-15, AC-16, AC-17, AC-18,
    AC-19, AC-20, AC-21, AC-22, AC-23, AC-24, AC-25, AC-30, AC-31 (UI), AC-32, AC-33, AC-34, AC-35,
    AC-36, AC-37, AC-38, AC-44.
    ```bash
    cd client && pnpm typecheck && pnpm test && pnpm build   # build catches runtime @devdigest/shared imports
    grep -rn "from \"@devdigest/shared\"" src/app/repos/\[repoId\]/multi-agent src/lib/hooks/multi-agent.ts | grep -v "import type"   # → no output
    ```
    Manual checks M1–M8 (§ Verification).

## Visual fidelity
Design source: `docs/designs/l07/screen_multiagent.jsx`. Labels are taken from the spec ACs when they
differ from the design copy.

| Screen state | Design source (lines) | Must match | Deliberate deviations |
|---|---|---|---|
| **Configure run** | `RunConfig` 107-148, `PersonaPickCard` 93-105, crumb 160 | Max width 720 centred. H1 "Run a Multi-Agent Review" + subtitle. Numbered steps "1 Pull request" (Dropdown trigger `#n · title` / "Select a pull request…") and "2 Agents to run" with "Select all"/"Clear all" on the right. Checkbox cards (check square, icon tile, name, description, mono estimate right). Run bar: primary button (icon `Users`) + mono estimate `≈ Xs · $Y · parallel fan-out`. | Card subtitle = agent description + model. Estimate from `/multi-agent/estimates` ("no history" / partial). Cards are `role="checkbox"`. Cap hint at 6. |
| **Empty: no PR** | 134-141 | Dashed box, `GitPullRequest` icon tile, "Pick a pull request first" + body. Step-2 number and label greyed. Button disabled. | — |
| **Empty: no agents** | `EmptyState` pattern 163-164 | `EmptyState` icon `Cpu`, centred, one CTA. | Copy from AC-10: "Enable agents to run reviews" / "Go to Agents" → `/agents` (design says "No agents selected" / "Configure run"). |
| **Columns** | Header 166-176, `MetaRow` 42-50, `ColumnsView` 52-65, `AgentColHeader` 12-19, `AgentFindingMini` 3-10 | Header row: "Configure run" pill (Settings icon), H1 "Multi-Agent Review", "N selected agents · parallel", Columns/Tabs segmented control right. Meta row: `#n` mono, bold title, right `Cpu` + "N agents · … s total · $…". Column card: 2px top colour border, icon tile + name + mono `s · $` + `CircularScore` 32. Findings as mini cards (severity colour left border, icon, title, mono `file:line`). Footer: `MonoLink` "View trace" + "N findings". | Drop "fan-out via worktrees". Add text status label + failure reason. Grid `repeat(N, minmax(220px,1fr))` with horizontal scroll (fixes the >5 wrap). "Recent runs" dropdown in the header row. Colours from a fixed palette. |
| **Tabs + detail** | `TabsView` 67-91 | Tab strip (icon, name, score coloured ≥70 ok / ≥50 warn / else crit, 2px underline). Detail card max width 760: `CircularScore` 44, name, summary, right "View trace" + mono `s · $`. Full `FindingCard` list. Disagreements below. | Finding cards are the existing `FindingCardEval` (Accept / Dismiss / Learn / Turn into eval case). |
| **Where agents disagree + Show only conflicts** | `ConflictsSection` 21-40 | `SectionLabel` icon `Activity` "Where agents disagree", right: "Show only conflicts" + `Toggle` 15. Group card: header `Code` icon + mono `file:line` + bold title. Grid of takes, `repeat(takes, 1fr)`, 1px dividers. Take = agent name, dot + UPPERCASE severity or muted "did not flag", note. | Toggle wrapped in `<label>` for an accessible name. Empty message per AC-33. |
| **Run not found** | `EmptyState` pattern 163-164 | Centred `EmptyState`, one CTA. | Title "Run not found", body "This multi-agent run does not exist or is not visible in this workspace.", CTA "Start new review" → `?view=configure`. |

PR page (T4): the "Multi-agent review…" item follows the existing `RunReviewDropdown` item style. The
group marker is a small muted text link next to the agent name in `RunHistory`. Section header copy
from `prdetail_runs.jsx:152` ("grouped by run · newest first") stays unchanged.

## Testing strategy
- No new test files (orchestrator rule). Each task keeps the existing suites green and updates an
  existing test only on a contract break: T1 already updates the `RunHistory.test.tsx` fixture.
- **server:** `cd server && pnpm typecheck && pnpm test`. This includes the `*.it.test.ts`
  testcontainers suites when Docker is up, which exercise the parallel executor, finding actions, SSE
  and the new migration. Also run `pnpm verify:l06` (contract parity incl. `contracts.test.ts`).
- **client:** `cd client && pnpm typecheck && pnpm test && pnpm build`.
- **Pure grouping and status logic:** T3 runs a throwaway scratchpad script (outside the repo) through
  `pnpm exec tsx`.
- **Runtime and UI behaviour:** V1–V12 and M1–M10 below, run once by the orchestrator on the isolated
  stack.
- reviewer-core and e2e are untouched. No run needed.

## Risks & mitigations
- **Concurrent implementers share one working tree.** A typecheck can transiently fail on another
  task's half-written file → re-run at the end. A failure inside another task's Owned paths is
  reported, not fixed.
- **Parallel agents hit provider rate limits (429)** more often than sequential runs → per-agent
  failure isolation (AC-5) records it as that column's `failed` reason. Concurrency stays at 6 max.
- **Learn double-click race** can insert two memory rows (select-then-insert, no unique index) → the
  button is disabled while pending. A unique expression index on `memory((sources->>'finding_id'))`
  would close it, but it lives in `knowledge.ts`, which is outside the owned paths. Noted, not done.
- **"Learned" is not shown after a reload** (no persisted flag) → a second click is idempotent and
  returns the same `memoryId`. Flagged to the spec owner.
- **Migration conflict with Feature B** → A merges first. B deletes its unmerged migration and
  regenerates (spec merge order).
- **Removing `Conflict`/`ConflictTake`/`AgentColumnFinding`** could break Feature B if it imported
  them (zero usages today) → called out in the merge notes for B.
- **Polling load**: 1 detail request every 2 s while running (≤6 agents, ≤300 findings) → stops at
  terminal. Read p95 is checked in V8.

## Verification (orchestrator, after T1–T5 land)

### Setup (isolated, binding)
```bash
docker start devdigest-postgres
docker exec devdigest-postgres createdb -U devdigest devdigest_review   # once; ignore "already exists"
export DATABASE_URL=postgres://devdigest:devdigest@localhost:5432/devdigest_review
cd server && pnpm db:migrate && pnpm db:seed
API_PORT=3102 WEB_PORT=3103 DATABASE_URL=$DATABASE_URL pnpm dev            # worktree server/
cd client && NEXT_PUBLIC_API_BASE=http://localhost:3102 pnpm exec next dev -p 3103   # worktree client/
API=http://localhost:3102; PSQL="docker exec devdigest-postgres psql -U devdigest -d devdigest_review -tAc"
# PR=<pr uuid>, REPO=<repo uuid>, A1..A3=<agent uuids> from: curl -s $API/agents | jq -r '.[]|.id+" "+.name'
```

### Static gates
```bash
cd server && pnpm typecheck && pnpm test && pnpm verify:l06
cd client && pnpm typecheck && pnpm test && pnpm build
for f in platform review-api observability; do diff server/src/vendor/shared/contracts/$f.ts client/src/vendor/shared/contracts/$f.ts; done   # empty
diff server/src/vendor/shared/contracts/trace.ts client/src/vendor/shared/contracts/trace.ts   # only the pre-existing comment hunk
git diff --stat main -- server/src/db/migrations   # exactly one new migration (+ meta)
git diff --name-only main | grep -E '^(server/src/modules/ci|agent-runner|reviewer-core|e2e)/' # → no output
```

### Runtime checks (API)
- **V1 (AC-1)** — start a group:
  ```bash
  R=$(curl -s -X POST $API/pulls/$PR/review -H 'content-type: application/json' -d "{\"agentIds\":[\"$A1\",\"$A2\",\"$A3\"]}")
  echo $R | jq '{ma: .multi_agent_run_id, n: (.runs|length)}'
  ```
  Expect a non-null `ma` and `n=3`. Then
  `$PSQL "select count(*) from agent_runs where multi_agent_run_id='<ma>'"` → `3`.
- **V2 (AC-2)** — first record `$PSQL "select (select count(*) from multi_agent_runs),(select count(*) from agent_runs)"`.
  Then post each body below and check the status code:

  | Body | Expected |
  |---|---|
  | `{"agentIds":[]}` | 422 |
  | `{"agentIds":["$A1","$A1"]}` | 400 |
  | 7 uuids | 422 |
  | `{"agentIds":["00000000-0000-0000-0000-000000000001"]}` | 404 |
  | `{"agentIds":["$A1"],"all":true}` | 400 |

  Re-run the count query: both counts are unchanged.
- **V3 (AC-3)** — `{"agentId":"$A1"}` → `.multi_agent_run_id == null`, and the `multi_agent_runs`
  count is unchanged.
- **V4 (AC-4, AC-5, Non-functional parallelism)**:
  ```bash
  $PSQL "select r.id, l->>'t', l->>'msg' from agent_runs r join run_traces t on t.run_id=r.id, jsonb_array_elements(t.trace->'log') l where r.multi_agent_run_id='<ma>' and (l->>'msg' like 'Starting review%' or l->>'msg' like 'Run complete%' or l->>'msg' like 'Run failed%') order by 2"
  ```
  Expect every "Starting review" before the first "Run complete". For AC-5, give one agent a provider
  without a key: that run is `failed` with an error, and the others are `done` with findings.
- **V5 (AC-6)** — use a PR with `$PSQL "select count(*) from pr_files where pr_id='<pr2>'"` = 0 whose
  head SHA is not in the local clone. Start a group: all runs are `failed`, the error mentions the
  empty or unavailable diff, and `$PSQL "select count(*) from reviews where run_id in (select id from agent_runs where multi_agent_run_id='<ma2>')"` = 0.
- **V7 (AC-12, AC-13)** — `curl -s $API/multi-agent/estimates | jq` matches
  `$PSQL "select agent_id, count(*), round(avg(duration_ms)), avg(cost_usd) from (select *, row_number() over (partition by agent_id order by ran_at desc) rn from agent_runs where status='done') x where rn<=10 group by agent_id"`.
  Agents with no rows show `samples 0` and nulls.
- **V8 (AC-17/18/20/22/26–31/41, read latency)**:
  ```bash
  curl -s -w '\n%{time_total}\n' $API/multi-agent-runs/<ma> | jq '{status,agent_count,total_duration_ms,total_cost_usd,cols:[.columns[]|{agent_name,status,error,n:(.findings|length)}],groups:[.groups[]|{file,start_line,title,is_conflict,takes:[.takes[]|.verdict]}]}'
  ```
  Expect `total_duration_ms` = max and `total_cost_usd` = sum of priced columns, groups ordered by
  file then line, no takes for failed runs, and the time below 0.3 s.
- **V9 (AC-29)** — run
  `$PSQL "select count(*), md5(string_agg(id::text||coalesce(accepted_at::text,'')||coalesce(dismissed_at::text,''),',' order by id)) from findings"`
  before and after 5 detail reads. The results are identical.
- **V10 (AC-34, AC-43)** — `curl -s $API/repos/$REPO/multi-agent-runs | jq 'length, [.[].ran_at]'`
  returns ≤10 items, newest first.
  `curl -s -o /dev/null -w '%{http_code}' $API/multi-agent-runs/00000000-0000-0000-0000-000000000000`
  returns `404`. A group id taken from another workspace (if one is seeded) also returns `404`.
- **V11 (AC-40)** — `curl -s $API/pulls/$PR/runs | jq '[.[]|.multi_agent_run_id]'` shows the group
  id on group runs and null on V3's run.
- **V12 (AC-45)** — `F=<finding id>`; run `curl -s -X POST $API/findings/$F/learn | jq .memoryId`
  twice and get the same id.
  `$PSQL "select count(*), max(scope), max(kind), max(length(content)), bool_and(embedding is null) from memory where sources->>'finding_id'='$F'"`
  returns `1|repo|learning|≤2000|t`. `curl … /findings/$F/reply` still returns 400.

### Manual UI checklist (web on :3103)
- **M1 (AC-38, AC-35, AC-8, AC-9, AC-10)**:
  - The sidebar shows "Multi-Agent Review" under WORKSPACE and it is highlighted on the page.
  - A repo with no group opens Configure.
  - Steps and labels match Visual fidelity.
  - With no PR, "Pick a pull request first" shows and the button is disabled.
  - With all agents deleted (scratch workspace), the "Enable agents" EmptyState shows.
- **M2 (AC-11, AC-12, AC-13)**:
  - The button reads "Select agents" / "Run 1 agent" / "Run multi-agent review (3)" at 0/1/3
    selections.
  - The estimate line shows; with an agent without history it shows "no history" and the partial
    form.
- **M3 (AC-7, AC-15, AC-16)**:
  - Starting on a never-opened PR switches to the results without a reload, and the trace shows
    "Diff ready — N changed file(s)" with N > 0.
  - With the API stopped, starting shows an inline error and keeps the selection.
- **M4 (AC-17–20, AC-25)**:
  - The columns update live; the DevTools network tab shows polling ≤3 s that stops when all runs are
    terminal and at most 1 EventSource.
  - A failed column shows its reason.
  - With 6 agents the columns scroll horizontally and each is at least 220 px wide.
- **M5 (AC-21, AC-22, AC-24)**:
  - "View trace" on a running column opens the drawer on Live log; on a done column it opens on
    Trace.
  - Tabs show name + score, summary, and full cards with confidence, rationale and suggested fix.
  - "Turn into eval case" is present, and absent for a deleted agent.
- **M6 (AC-23)** — Accept in Tabs, then open the PR page: the finding shows "accepted" there too.
- **M7 (AC-30–33)**:
  - "Where agents disagree" shows "did not flag" for a done agent.
  - The toggle filters to conflicts; with none it shows the AC-33 message.
- **M8 (AC-34, AC-36, AC-37, AC-44)**:
  - Reloading `?run=<id>` shows the same run.
  - The bare page shows the latest run and the "Recent runs" list (2+ runs).
  - "Start new review" and "Configure run" prefill the PR and agents.
  - `?run=00000000-0000-0000-0000-000000000000` shows "Run not found" + "Start new review".
- **M9 (AC-39, AC-40)**:
  - The PR page "Multi-agent review…" opens Configure with that PR selected.
  - Group runs in the run history show the "Multi-agent run" marker linking to the results.
- **M10 (AC-45 UI)** — Learn on a finding (PR page and Tabs) reads "Learned" afterwards, and V12
  shows one row.

### Measurement (AC-42) — orchestrator only
On the isolated stack, with the same PR (same head SHA) and the same agent models:
1. Run 1 agent once.
2. Run the same agent plus 2 others once (3 agents).

Then create `docs/l07/multi-agent-measurements.md` with these fields as measured (no adjustment):
- PR, head SHA, date;
- agent names + provider/model;
- wall-clock from the start request to the last terminal agent (client timestamp before POST →
  first poll showing no `running`);
- per-agent and total tokens in/out, per-agent and total cost:
  `$PSQL "select a.name, r.provider, r.model, r.duration_ms, r.tokens_in, r.tokens_out, r.cost_usd, r.findings_count from agent_runs r left join agents a on a.id=r.agent_id where r.multi_agent_run_id='<ma>'"`;
- raw findings count, group count and conflict count (from `GET /multi-agent-runs/<ma>`:
  `[.columns[].findings|length]|add`, `.groups|length`, `[.groups[]|select(.is_conflict)]|length`);
- both multi-agent run ids. The 1-agent run must also use the `agentIds` form so it has a group id.

Also confirm the parallelism Non-functional: 3-agent wall-clock < sum of the three `duration_ms`.

## Red-flags check
- [x] Every spec `AC-N` maps to a task (coverage table; AC-42 to the orchestrator). No requirement is
      restated or re-questioned here.
- [x] No specification was authored or edited. Requirements were taken as input.
- [x] Execution mode is recorded (multi-agent, 5 tasks) and the plan is shaped for it.
- [x] Dependencies form a DAG: T1 → {T2, T3, T4, T5}, no cycles.
- [x] (multi-agent) Concurrent tasks T2–T5 have non-overlapping Owned paths. T1 touches one line in
      T2's `run.repo.ts` and the `RunHistory.test.tsx` fixture, but T1 finishes before any of them
      start.
- [x] Every Acceptance is a command, a scratch-script assertion, or a V/M check with an observable
      result.
- [x] Edits to existing shared contracts are called out: `observability.ts` (breaking, unused types
      removed), `review-api.ts` (not in the owner table, additive), `RunRequest`, `RunSummary`.
