# Implementation Plan: Eval Pipeline — regression set for review agents

## Overview
Turn accepted / dismissed findings into **eval cases** (one mechanical expectation each:
`must_find` | `must_not_flag` on `file` + new-side line range, with an immutable, server-derived diff
snapshot), run an agent over a **frozen snapshot** of its active cases with the real review engine
(diff-only context, mandatory grounding), and score the output with a **pure, LLM-free** function
(recall, labelled-location precision, grounding pass rate, invalid citations). Runs keep model, prompt
version, dataset version, config snapshot, cost and tokens, so two runs can be compared. Surfaces:
"Turn into eval case" on both finding-card surfaces (preview + edit before save), an **Evals** tab in
the Agent editor, an **Eval Dashboard** in the sidebar, a per-agent eval page (KPI deltas, trend chart,
history, compare) and a run-detail drawer. `cd server && pnpm verify:l06` proves it hermetically.
Source: `specs/eval-pipeline.md` (SPEC-2026-12-08-eval-pipeline, AC-1 … AC-70 incl. AC-13a/13b,
AC-23a, AC-26a, AC-36a, AC-43a). Cross-review decisions: `docs/plans/eval-pipeline.cross-review.md`
(rows 1–19); this revision implements every Accepted / Partially accepted row as scoped there.

## Execution mode
multi-agent (parallel). The coordinator chose it. Phase 1 (contracts + DB schema) runs two tasks
concurrently. Phase 2 runs the pure core, curated seed and client data layer in parallel, then the
repository. Phase 3 joins the server slice (service / executor / routes) while two client tasks build
the finding-card flow and the shared eval components. Phase 4 adds the hermetic server suite +
`verify:l06` / `verify:l06:it` and the client pages. Phase 5 is the optional manual Case Editor.
Phase 6 is the final join: seeded smoke plus the three **real** sensitivity runs, recorded in the doc.
Concurrent tasks have non-overlapping owned paths. No worktree isolation.

```mermaid
flowchart LR
  T1[T1 contracts + parity] --> T3[T3 pure core]
  T1 --> T4[T4 repository + case input]
  T2[T2 schema + generated migration] --> T4
  T3 --> T4
  T1 --> T5[T5 curated seed]
  T2 --> T5
  T1 --> T6[T6 client data layer + nav]
  T3 --> T7[T7 service + executor + routes]
  T4 --> T7
  T6 --> T8[T8 card action on both surfaces + case modal]
  T6 --> T9[T9 shared eval components + run drawer]
  T5 --> T10[T10 server suite + verify:l06 + verify:l06:it + sensitivity script]
  T7 --> T10
  T8 --> T11[T11 Evals tab + dashboard + agent eval page]
  T9 --> T11
  T7 --> T12[T12 optional manual Case Editor]
  T10 --> T12
  T11 --> T12
  T5 --> T13[T13 final join: seeded smoke + real sensitivity runs]
  T7 --> T13
  T10 --> T13
  T11 --> T13
  T12 -.optional.-> T13
```

One schedule (each task starts once): wave 1 {T1, T2} → wave 2 {T3, T5, T6} → wave 3 {T4, T8, T9}
→ wave 4 {T7} (T8 / T9 may still be running) → wave 5 {T10, T11} → wave 6 {T12, optional} → wave 7
{T13}. T13 waits for T12 only if T12 was started.

## Requirements (verified)
The requirements are the spec's ACs, taken as input and not restated in full (see
`specs/eval-pipeline.md` §Acceptance criteria). In scope by coordinator decision: **all P1**, plus the
P2 for history + compare, the Eval Dashboard in the sidebar, the Evals tab, preview + edit before save,
the run-detail view (AC-43a, cross-review #12), and the cheap P3 extras (KPI delta AC-53, trend chart
AC-54). Optional late phase: manual Case Editor (AC-20, AC-21). Out of scope: AC-55 "Run all agents"
(P3, not requested).

- R-Data (AC-1 … AC-5): case / run / per-case-result storage; template `eval_cases` rows become
  `draft` and are excluded from runs (no ownership-repair flow, cross-review #5); a **new generated**
  migration only.
- R-TurnInto (AC-6 … AC-16, AC-13a, AC-13b): the card action on **both** card surfaces (findings panel
  and compact Files-changed card), disabled while undecided, hidden when the agent is gone; preview
  without saving, showing the PR head SHA and a mismatch warning; accepted → `must_find`, dismissed →
  `must_not_flag` draft with Save as draft / Confirm & save; editable fields; the expected range
  highlighted in a read-only diff snippet; **input and provenance derived server-side and immutable**;
  the decision re-checked at save; activation explicit; UTF-8 byte limits; the range inside parsed
  hunks; duplicate → 409 with the existing id / "Open eval case".
- R-Cases (AC-17 … AC-19): list with the latest-done-run outcome, edit with validation and
  `updated_at`, delete keeps history (results keyed by frozen case id).
- R-Run (AC-22 … AC-30, AC-23a, AC-26a): 202 + background run; one REPEATABLE READ,
  workspace-scoped snapshot with stable skill order; `dataset_version` / `prompt_version`; real engine
  with diff-only context, fixed task text, PR title / body only through the engine's untrusted framing,
  case name / notes never sent; immutability; atomic incremental result + progress; 422 with no active
  cases; fail fast without provider credentials.
- R-Score (AC-31 … AC-39, AC-36a): pure scoring; exact-then-unique-alias path matching; overlap rule;
  FP / unlabelled / duplicate rules; null denominators; grounding pass rate; errored-case exclusion;
  all-errored → failed with counts kept; precision labelled as a labelled-location proxy with counts
  beside every rate.
- R-Visibility (AC-40 … AC-43, AC-43a): Evals tab, run fields, cost null when any billable usage is
  unknown, live progress ≤ 5 s through a lightweight projection, run-detail drawer with partial counts.
- R-Compare (AC-44 … AC-48): paged history, exactly-two selection, deltas + prompt diff + skills diff +
  flipped cases (only cases scored in both runs), dataset-mismatch warning, not-done handling, 422 / 404.
- R-Dashboard (AC-49 … AC-54): sidebar entry, agent rows from an explicit latest-done query + sparkline,
  20 recent runs, empty state, KPI delta vs the previous same-dataset done run (server lookup), trend
  chart with tooltip (model / prompt version / dataset version / cost / trials) and dataset markers.
- R-Curated (AC-56 … AC-58): ≥ 8 idempotent curated cases (≥ 5 `must_find`, ≥ 3 `must_not_flag`) for
  the seeded **Security Reviewer**. Three **real** sensitivity runs are executed after implementation
  (T13) through a script that uses `PUT` and restores the exact pre-test prompt, then recorded with run
  ids, model, dataset version, prompt versions and deltas.
- R-Verify (AC-59 … AC-62): `pnpm verify:l06` is **hermetic** (no model, key, network, Docker or
  Postgres) and covers (a)–(g) in < 60 s; the testcontainers suite is a separate `pnpm verify:l06:it`
  that skips without Docker.
- R-Security (AC-63 … AC-67): workspace scoping → 404 (snapshot joins included); validation failures
  → **422** `validation_error` with the field path, following the app's error handler (cross-review #14);
  mass-assignment strip; no secrets in snapshots; 5/min start limit + one active run per agent (409);
  ≤ 100 cases (422).
- R-Robustness (AC-68 … AC-70): interrupted runs failed on app boot, finding deletion nulls the source
  link (provenance kept), agent deletion cascades.
- Non-functional: scoring 100 cases × 100 findings < 50 ms; reads indexed with no model call (p95 is
  **not** measured in this plan, per cross-review #13); per-case timeout 120 s (the provider call is not
  cancelled, a documented limit per #11); concurrency ≤ 2; WCAG 2.1 AA.

## Open questions & recommendations
Structural questions were answered by the coordinator and the cross-review. Remaining defaults:

- Spec text drift: **AC-64 still reads "`400`"** while cross-review #14 decided "rejected → spec
  amended to 422". This plan follows the decision and the app convention (`server/src/app.ts:129`,
  `validation_error` → 422). Coordinator: please align the AC-64 sentence. The plan does not edit the spec.
- Q (AC-13b, review head SHA): no per-review head SHA is stored (`reviews` has none; only
  `pull_requests.head_sha` and `pull_requests.last_reviewed_sha`). → default: the preview reports
  `pr_head_sha` and `reviewed_head_sha = pull_requests.last_reviewed_sha`. `head_sha_mismatch` is true
  when they differ **or** the reviewed SHA is null ("cannot confirm"). Both SHAs are shown and saving is
  allowed. Limit (documented): `last_reviewed_sha` is per PR, not per review. Persisting each review's
  exact input stays out of scope (cross-review #1).
- Q (AC-4 vs AC-1, shape): unchanged. `expectation_kind`, `file`, `start_line`, `end_line`, `agent_id`
  are nullable in the DB; `status NOT NULL DEFAULT 'draft'` covers AC-4 with no data SQL. Legacy rows
  are excluded from runs and have no repair flow (cross-review #5).
- Q (table naming): unchanged. The legacy `eval_runs` stays untouched; new `eval_suite_runs` +
  `eval_case_results`; `eval_cases` gets additive columns only, so `drizzle-kit generate` never prompts.
- Decision (cross-review #6): `eval_case_results` is keyed `(run_id, frozen_case_id)`, unique, with
  **no FK to `eval_cases`**. Deleting a live case mid-run cannot break result inserts. The run detail
  marks a result whose `frozen_case_id` no longer exists as "case deleted".
- Decision (cross-review #7): provenance is immutable. New columns `source_kind text NOT NULL DEFAULT
  'manual'` (`finding|manual`), `source_pr_id uuid NULL`, `source_head_sha text NULL`.
  `source_finding_id` keeps `ON DELETE SET NULL` (AC-69), while `source_kind = 'finding'` still marks
  the case as finding-sourced after deletion, so the input stays immutable. `input` and every
  `source_*` field are absent from `EvalCasePatch`; sending them gets 422. Activation is explicit: the
  client sends `status`, the server never infers `active`, and a draft becomes active only through a
  PATCH with `status: 'active'`.
- Decision (cross-review #9): scoring matches the **exact** path first. An alias with a leading
  `a/` / `b/` stripped is accepted only when it resolves to **exactly one** path in the case's parsed
  file set. `./` and a leading `/` are always stripped (spec §Scoring). Save-time validation requires
  `file` to be an exact parsed path.
- Decision (cross-review #8, partial): diff size is measured in **UTF-8 bytes** (contract refine with
  `new TextEncoder().encode(s).byteLength`, plus a server re-check with `Buffer.byteLength`). An
  expectation range must lie **inside a parsed hunk**: both endpoints in one hunk's parsed new-side
  line span, with no fallback to the declared header range, **and** `groundFindings` keeps it. Full
  hunk-grammar validation is deferred (documented).
- Decision (cross-review #10): the executor passes a **fixed** `task` (`EVAL_TASK_TEXT = "Review the
  following pull request diff."`, constant). The PR title and body are sent only as `prDescription`
  (`"Title: <title>\n\n<body>"`), which the engine truncates and wraps as untrusted. Case name and notes
  are never in the request. `output_schema` in the snapshot is **recorded metadata only**, because the
  engine always uses its built-in `Review` schema (documented).
- Decision (cross-review #11, partial): case cost is `null` when usage is unknown, **including errored
  cases** whose usage is unknown. Run cost is `null` if any case cost is `null`. A timed-out provider
  call is not cancelled, and its late completion is ignored; this is documented in
  `docs/evals/sensitivity.md` §Limits and in a code comment.
- Decision (cross-review #13): `GET /agents/:id/eval-runs` and the new `GET /eval-runs/:id/status`
  return the **lightweight** `EvalRun` projection (no snapshots, inputs or findings). Only
  `GET /eval-runs/:id` returns detail, and its `cases_snapshot` / results omit `input.diff` (the drawer
  shows findings, not diffs). A new `GET /agents/:id/eval-summary` returns `latest_done`,
  `previous_same_dataset_done` and up to 50 trend points from explicit queries, which serves the KPI
  delta and the chart. The dashboard also uses an explicit latest-done query per agent, independent of
  the latest status. Additive contracts: `EvalAgentSummary`, `EvalTrendPoint`.
- Decision (chart): the vendored `LineChart` has no tooltip, marker or gap support, so `TrendChart` is
  built directly on `recharts` (already a client dependency, no lockfile change) and the vendored chart
  is not edited.
- Rec (pre-existing, not changed here): agent ↔ skill link writes do not check the skill's workspace
  (`modules/agents/service.ts`). The eval snapshot defends with workspace-scoped joins (AC-23a);
  fixing the link write belongs in the agents module.
- Rec (onion): `parseUnifiedDiff` (adapters ring) is imported only in `modules/eval/case-input.ts`
  (precedent: `reviews/diff-loader.ts`). The snapshot transaction reads `agents` / `agent_skills` /
  `skills` tables inside `modules/eval/repository.ts`, because one REPEATABLE READ transaction cannot
  span `container.agentsRepo` (bound to the root DB). Both edges are listed for architecture-reviewer.

## Affected modules & contracts
- **server** — new module `modules/eval/` (types, constants, scoring, versioning, compare, case-input,
  repository, service, executor, routes); one line in `modules/index.ts`; `db/schema/eval.ts`
  (additive) + one **generated** migration; seed gains the curated set; `package.json` gains
  `verify:l06` and `verify:l06:it`; `server/scripts/eval-sensitivity.ts`; tests `server/test/eval-*`.
- **client** — hooks `lib/hooks/eval.ts`; sidebar entry (`vendor/ui/nav.ts`, deliberate vendor edit);
  the card action on FindingCard in both the findings panel and the compact Files-changed rendering;
  the case modal; shared components under `src/components/eval/` (including the run-detail drawer and
  a recharts `TrendChart`); Evals tab; pages `/eval` and `/eval/[agentId]`; i18n `eval.json` (extended),
  `evalCase.json` (new).
- **reviewer-core** — **no change**. `reviewPullRequest` and `groundFindings` are consumed as-is.
- **docs** — `docs/evals/sensitivity.md` (procedure in T10, real results in T13).
- **e2e** — no change.
- **Contracts** — **explicit callout: edits to existing vendored contract files.**
  - NEW `contracts/eval.ts`, byte-identical in `server/src/vendor/shared/` and `client/src/vendor/shared/`.
  - EDIT `contracts/knowledge.ts` (both): remove template `EvalPerTrace`, `EvalRun`, `EvalCase`; move
    `EvalOwnerKind` to `eval.ts`; the client copy becomes byte-identical to the server copy (gains
    comments + `AgentVersionConfig` / `AgentVersion`, additive).
  - EDIT `contracts/eval-ci.ts` (both): remove template `EvalCaseInput`, `EvalRunRecord`,
    `EvalRunResult`, `EvalTrendPoint`, `EvalDashboard` and now-unused imports; the client copy becomes
    byte-identical to the server copy (gains `AgentManifest`; the provider enum widens to `openrouter`).
  - EDIT `index.ts` (both): `export * from './contracts/eval.js'`.
  - Breaking for: nothing at runtime. The only consumer of a removed name is the `EvalRun` fixture in
    `server/test/contracts.test.ts`, which T1 replaces.
- **Vendor UI callout** — `client/src/vendor/ui/nav.ts` gets one SKILLS LAB item
  `{ key: "eval", label: "Eval Dashboard", icon: <verified>, href: "/eval" }`.

## Architecture changes
- **DB (`server/src/db/schema/eval.ts`)**, additive only:
  - `eval_cases` + `agent_id uuid NULL → agents ON DELETE CASCADE`, `expectation_kind`, `file`,
    `start_line`, `end_line` (nullable), `severity`, `category`, `source_kind text NOT NULL DEFAULT
    'manual'`, `source_finding_id uuid NULL → findings ON DELETE SET NULL`, `source_pr_id uuid NULL`
    (no FK, provenance only), `source_head_sha text NULL`, `status text NOT NULL DEFAULT 'draft'`,
    `created_at`, `updated_at` (timestamptz, default now). Existing `input_diff`, `input_files`,
    `input_meta`, `notes`, `name` hold the snapshot. Indexes: `(workspace_id, agent_id)`, unique
    `(agent_id, source_finding_id) WHERE source_finding_id IS NOT NULL`.
  - NEW `eval_suite_runs`: as before (status, provider, model, prompt / agent / dataset versions,
    snapshots jsonb, `case_count`, `progress_done`, metric + count columns, `cost_usd`, tokens,
    timestamps, `duration_ms`, `trials` default 1, `error`). Indexes `(agent_id, started_at desc)`,
    `(workspace_id, started_at desc)`, `(agent_id, status, finished_at desc)` (latest-done lookup), and
    partial unique `(agent_id) WHERE status IN ('queued','running')`.
  - NEW `eval_case_results`: `id`, `run_id → eval_suite_runs CASCADE`, **`frozen_case_id uuid NOT NULL`
    (no FK)**, unique `(run_id, frozen_case_id)`, `case_snapshot`, `kept_findings`,
    `dropped_findings`, `matched`, `matched_finding_ids`, the per-case counts, `passed`, `errored`,
    `error`, `cost_usd` (null when unknown), tokens, `duration_ms`, `created_at`.
  - Legacy `eval_runs`: untouched, `@deprecated` comment.
- **Contracts (`contracts/eval.ts`)**: the spec §Contracts shapes plus the decisions above:
  - `EvalCaseCreate` = `z.discriminatedUnion('source', [{ source: 'finding', source_finding_id,
    …AC-12 fields, status }, { source: 'manual', input, …AC-12 fields, status }])`. The finding branch
    has **no** `input`; unknown keys are stripped.
  - `EvalCasePatch` = AC-12 fields + `status`. It has no `input` and no `source_*`, and `.strict()` so
    a forged `input` gets 422 (AC-13a).
  - `EvalCase` + `source_kind`, `source_pr_id`, `source_head_sha`.
  - `EvalCaseDraft` + `pr_head_sha`, `reviewed_head_sha: string | null`, `head_sha_mismatch: boolean`,
    `narrowed_to_file`, `notice?`.
  - `EvalRun` (light projection), `EvalRunDetail` (snapshots without `input.diff`, + `results`),
    `EvalRunResult` with `frozen_case_id`, `case_deleted: boolean`.
  - `EvalAgentSummary { latest_done: EvalRun | null, previous_same_dataset_done: EvalRun | null,
    trend: EvalTrendPoint[] (≤ 50) }`, `EvalTrendPoint { run_id, finished_at, recall, precision,
    grounding_pass_rate, model, provider, prompt_version, agent_version, dataset_version, cost_usd,
    trials }`.
  - `EvalDashboard` agent rows carry `latest_run` **and** `latest_done`.
  - Limits: name 1–120, file 1–1,024 without NUL, lines 1–1,000,000, diff ≤ 524,288 **UTF-8 bytes**,
    notes ≤ 4,000.
- **`server/src/modules/eval/`**:
  - `types.ts`, `constants.ts` (T1): including `EVAL_TASK_TEXT`, `TREND_POINTS = 50`.
  - `scoring.ts` (T3, pure): `normalizePath` (`\`→`/`, strip `./`, leading `/`),
    `resolveCitedPath(cited, parsedFiles)` (exact → unique `a/`/`b/` alias → null), `rangesOverlap`,
    `scoreCase`, `aggregateRun` (counts always filled, rates null on zero denominators, cost null rule).
  - `versioning.ts` (T3): `datasetVersion` (canonical JSON of expectation + input per case; case `name`
    and `notes` are excluded because they never reach the model), `promptVersion`.
  - `compare.ts` (T3): deltas, dataset diff, skills diff, `flipped_cases` **only for frozen case ids
    scored (not errored) in both runs**, warnings (incl. "partial run: N errored").
  - `case-input.ts` (T4): `deriveInputFromFinding`, `parseCaseDiff`, `validateExpectation`.
  - `repository.ts` (T4): the only eval file touching `db/schema`. It includes the REPEATABLE READ
    snapshot transaction and the atomic result + progress write.
  - `service.ts`, `executor.ts`, `routes.ts` (T7).
- **Client**:
  - `lib/hooks/eval.ts` (T6): polling uses `useEvalRunStatus(runId)` → `GET /eval-runs/:id/status`
    every 3 s while `queued|running` and invalidates cases / runs / summary / dashboard on a terminal
    status. `useEvalRunDetail` is fetched only when the drawer opens.
  - `components/eval/` (T8: `EvalCaseModal`, `RangeSnippet`; T9: the rest incl. `RunDetailDrawer`,
    `TrendChart`).

## Phased tasks

> Insights protocol: every implementer reads the target package `INSIGHTS.md` first and names the
> entries that apply. ONLY T10 writes `server/INSIGHTS.md`; ONLY T11 writes `client/INSIGHTS.md`. Other
> tasks put candidates in their report. Server ESM: relative imports carry `.js`. Client: `import type`
> only from `@devdigest/shared`. Validation status everywhere in this plan is **422**
> (`validation_error`, field path in `details`).

### Phase 1 — Contracts and schema (T1 ∥ T2)

- **T1 — Eval contracts (both copies), drift reconciliation, parity test, module types**
  - **Action:** (1) Create `contracts/eval.ts` (server) with every shape under Architecture changes,
    taking field names from spec §Contracts. (2) In the server copy, remove the template `Eval*` blocks
    from `knowledge.ts` / `eval-ci.ts`, move `EvalOwnerKind`, fix the imports and header comment, and add
    the `eval.js` export to `index.ts`. (3) Copy `eval.ts`, `knowledge.ts`, `eval-ci.ts`, `index.ts`
    byte-for-byte to the client copy. (4) `server/test/contracts.test.ts`: replace the template fixture
    with: a full `EvalCase` round-trips; a 121-char name, `\0` in `file`, `start_line: 0`, unknown kind
    are rejected; a diff of 262,145 `é` characters (524,290 UTF-8 bytes but only 262,145 UTF-16 units)
    is **rejected**, while 524,288 ASCII bytes is accepted; `EvalCaseCreate` with `source: 'finding'`
    strips a forged `input`; `EvalCasePatch` with `input` or `source_finding_id` fails; the
    `EvalAgentConfigSnapshot` key set has no `/key|token|secret/i`; an `EvalRun` with `metrics: null`
    parses. (5) `server/test/eval-contract-parity.test.ts`: auto-discover server contract files matching
    `/export const Eval/`, union them with `[contracts/eval.ts, contracts/knowledge.ts,
    contracts/eval-ci.ts, index.ts]`, assert `Buffer.equals` per file (AC-60d), and assert
    `specs/eval-pipeline.md` exists (AC-60g). (6) `modules/eval/types.ts` + `constants.ts`.
  - **ACs:** AC-1, AC-2, AC-3, AC-13a (contract side), AC-16, AC-60d, AC-60g, AC-64, AC-65
  - **Module:** server + client (vendored) · **Type:** backend
  - **Skills to use:** zod, typescript-expert, onion-architecture
  - **Owned paths:** `server/src/vendor/shared/contracts/{eval,knowledge,eval-ci}.ts`,
    `server/src/vendor/shared/index.ts`, `client/src/vendor/shared/contracts/{eval,knowledge,eval-ci}.ts`,
    `client/src/vendor/shared/index.ts`, `server/test/contracts.test.ts`,
    `server/test/eval-contract-parity.test.ts`, `server/src/modules/eval/types.ts`,
    `server/src/modules/eval/constants.ts`
  - **Depends-on:** none
  - **Risk:** medium (edits existing vendored contracts)
  - **Known gotchas:** both copies move together (server INSIGHTS 2026-06-14). Contract changes break
    inline fixtures in `contracts.test.ts`. Duplicate names across `export *` are a TS error. `TextEncoder`
    is global in Node and browsers, so the refine works in both copies. The client never runtime-imports
    these (client INSIGHTS 2026-11-28).
  - **Acceptance:** `cmp` of the four files (server vs client) exits 0 for each;
    `cd server && pnpm vitest run test/contracts.test.ts test/eval-contract-parity.test.ts` green;
    `pnpm typecheck` green in server and client; `grep -rn "EvalPerTrace\|EvalRunRecord" server/src client/src`
    returns nothing.

- **T2 — DB schema (additive) + generated migration**
  - **Action:** Edit `server/src/db/schema/eval.ts` exactly as listed (incl. `source_kind`,
    `source_pr_id`, `source_head_sha`; `frozen_case_id` with **no FK** and unique `(run_id,
    frozen_case_id)`; the latest-done index; the partial unique indexes via
    `uniqueIndex(...).on(...).where(sql\`...\`)`; legacy `eval_runs` `@deprecated`). Then run **only**
    `cd server && pnpm db:generate`. Never hand-edit the SQL. If the generator asks a rename question,
    stop and fix the schema (nothing may be dropped or renamed).
  - **ACs:** AC-1, AC-2, AC-3, AC-4, AC-5, AC-15, AC-19 (results survive case deletion), AC-66, AC-69, AC-70
  - **Module:** server · **Type:** backend
  - **Skills to use:** drizzle-orm-patterns, postgresql-table-design, onion-architecture
  - **Owned paths:** `server/src/db/schema/eval.ts`, `server/src/db/migrations/0015_*.sql`,
    `server/src/db/migrations/meta/_journal.json`, `server/src/db/migrations/meta/0015_snapshot.json`
  - **Depends-on:** none
  - **Risk:** medium
  - **Known gotchas:** never hand-edit migrations (root CLAUDE.md). `strict: true` prompts on drop + add.
    Index FK columns manually. `NOT NULL` without a default on `eval_cases` would fail on existing rows.
  - **Acceptance:** `git status --porcelain server/src/db/migrations` shows only added `0015` files and a
    modified `_journal.json` (append-only); `git diff server/src/db/migrations/0014*` is empty;
    `grep -cE "DROP|RENAME" server/src/db/migrations/0015_*.sql` = 0;
    `grep -n "eval_cases" server/src/db/migrations/0015_*.sql | grep -c REFERENCES` shows no FK from
    `eval_case_results` to `eval_cases`; `pnpm typecheck` green.

### Phase 2 — Server core ∥ seed ∥ client data layer (T3 ∥ T5 ∥ T6, then T4)

- **T3 — Pure core: scoring, version hashes, compare (+ unit tests)**
  - **Action:** Implement `scoring.ts`, `versioning.ts`, `compare.ts` per Architecture changes.
    Scoring path rule: `resolveCitedPath` exact first; the `a/`/`b/` alias only if unique in the case's
    parsed file set (from `case_snapshot.input.files`); ambiguous → no match. `aggregateRun` always
    returns the counts (`cases_total`, `cases_errored`, scored cases, TP, FP, unlabelled, duplicates),
    with rates null on zero denominators. All errored → `failed`, null rates, counts kept, first error.
    Cost is null if **any** case cost is null (errored cases included). Tests:
    - `eval-scoring.test.ts`: AC-32 incl. partial overlap + reversed range; AC-33 wrong file /
      disjoint / adjacent / match only in dropped; AC-34; AC-35; AC-36 (a must_not_flag violation lowers
      precision; unlabelled; duplicates); AC-37; AC-38 / AC-39 (counts present when rates are null);
      AC-42 (null vs 0, an errored case with unknown cost → run cost null); path rules (exact wins over
      alias; unique `b/src/x.ts` → `src/x.ts` matches; with both `a/x.ts` and `x.ts` in the set, `x.ts`
      matches exactly and an ambiguous alias does not); determinism; no-LLM spy (0 calls) + an import
      allowlist on `scoring.ts`; perf 100 × 100 < 50 ms.
    - `eval-versioning.test.ts`: AC-24, including that changing only a case `name` / `notes` does not
      change `dataset_version`; AC-25.
    - `eval-compare.test.ts`: AC-45, AC-46, AC-47; flips computed only for cases scored in both runs
      (an errored-in-one case is not a flip); partial-run warning.
  - **ACs:** AC-24, AC-25, AC-31 … AC-39, AC-42, AC-45, AC-46, AC-47, AC-60a, AC-60b, AC-60e, NFR perf
  - **Module:** server · **Type:** backend
  - **Skills to use:** onion-architecture, typescript-expert, zod
  - **Owned paths:** `server/src/modules/eval/{scoring,versioning,compare}.ts`,
    `server/test/eval-scoring.test.ts`, `server/test/eval-versioning.test.ts`, `server/test/eval-compare.test.ts`
  - **Depends-on:** T1
  - **Risk:** medium
  - **Known gotchas:** full-file kinds pass grounding on file presence alone (Limit 7). No partial cost
    sums (reviewer-core INSIGHTS 2026-11-29). Canonical JSON must sort keys.
  - **Acceptance:** `cd server && pnpm vitest run test/eval-scoring.test.ts test/eval-versioning.test.ts test/eval-compare.test.ts`
    green; `grep -nE "from '(\.\./|drizzle|@devdigest/reviewer-core)|db/|adapters/|container" server/src/modules/eval/{scoring,versioning,compare}.ts`
    returns nothing.

- **T4 — Eval repository + server-side case input**
  - **Action:**
    - `case-input.ts` (the single importer of `parseUnifiedDiff`):
      - `deriveInputFromFinding(source, finding)`: assemble the stored PR diff from `pr_files` patches,
        then apply the AC-13 rules with sizes in UTF-8 bytes (`Buffer.byteLength`). Refuse with
        `diff_empty | diff_unparseable | diff_too_large`. Return the snapshot plus provenance
        (`source_pr_id`, `source_head_sha = pr.head_sha`), `pr_head_sha`, `reviewed_head_sha =
        pr.last_reviewed_sha` and `head_sha_mismatch` (AC-13b).
      - `validateExpectation(input, exp)`: `file` must be an exact parsed path; both endpoints must lie
        inside one parsed hunk's new-side line span (no declared-range fallback); and `groundFindings`
        must keep a synthetic finding. Otherwise `ValidationError` naming `file` / `start_line` /
        `end_line`.
    - `repository.ts`:
      - Case CRUD. `insertCase` maps the unique violation on `(agent_id, source_finding_id)` to
        `DuplicateCaseError(existingId)`. `update` bumps `updated_at`. List by agent with the outcome
        from the latest **done** run.
      - `loadFindingSource(ws, findingId)`: workspace-scoped joins finding → review → PR → repo →
        `pr_files`, plus the finding's decision.
      - `createRunWithSnapshot(ws, agentId, build)`: **one transaction at `isolationLevel: 'repeatable
        read'`**. It reads the agent (workspace-scoped), its enabled linked skills joined on
        `skills.workspace_id = ws` and ordered by `agent_skills.order, skills.id`, and its active,
        complete cases ordered by `id` (≤ 101). It calls `build` (computes the snapshots and hashes),
        then inserts the run. The active-run unique violation → `ActiveRunExistsError(id)`.
      - `recordCaseResult(runId, result)`: insert the `(run_id, frozen_case_id)` row **and** `progress_done
        = progress_done + 1` in **one transaction** (idempotent on a conflict).
      - `markRunning`, `finishRun`, `failRun`, `failInterrupted()`.
      - `getRunStatus(id)`: light columns only. `listRuns(agentId, cursor)`: keyset, light columns.
      - `getRunDetail(id)`: strips `input.diff` from the snapshots. `listResults(runId)` with a
        `case_deleted` flag.
      - `latestDone(agentId)`, `previousSameDatasetDone(agentId, before, datasetVersion)`,
        `trend(agentId, 50)`.
      - `dashboard(ws)`: per agent, the latest run and the latest done run as separate explicit
        queries; sparkline of 10; 20 recent runs.
  - **ACs:** AC-3, AC-4, AC-13, AC-13a (derivation), AC-13b, AC-14, AC-15, AC-16, AC-17, AC-18, AC-19,
    AC-23, AC-23a, AC-28 (atomic), AC-43 (light projection), AC-44, AC-50, AC-51, AC-53, AC-54 (data),
    AC-63, AC-67, AC-68
  - **Module:** server · **Type:** backend
  - **Skills to use:** drizzle-orm-patterns, postgresql-table-design, onion-architecture, security, typescript-expert
  - **Owned paths:** `server/src/modules/eval/repository.ts`, `server/src/modules/eval/case-input.ts`
  - **Depends-on:** T1, T2, T3
  - **Risk:** high (transaction isolation + workspace scoping)
  - **Known gotchas:** `pr_files` exist only after `GET /pulls/:id` (server INSIGHTS 2026-11-28). An empty
    diff must refuse, or the engine silently "approves" it. Expectations on removed lines fail (intended).
    `container.agentsRepo` is bound to the root DB, so the snapshot must query the tables inside the
    transaction (Rec above). Drizzle: `db.transaction(fn, { isolationLevel: 'repeatable read' })`.
  - **Acceptance:** `pnpm typecheck` green; `grep -ln "parseUnifiedDiff" server/src/modules/eval/*.ts`
    prints only `case-input.ts`; `grep -ln "db/schema\|drizzle-orm" server/src/modules/eval/*.ts`
    prints only `repository.ts`; `grep -n "repeatable read" server/src/modules/eval/repository.ts`
    matches. Behaviour is verified by T10.

- **T5 — Curated seed set for the Security Reviewer**
  - **Action:** `server/src/db/seed-eval-cases.ts`: `CURATED_EVAL_CASES` (≥ 8: ≥ 5 `must_find`, ≥ 3
    `must_not_flag`; small realistic diffs with correct new-side lines; fake secrets only; each
    must_not_flag range covers its whole clean hunk; each `file` is the exact parsed path) and
    `seedEvalCases(db, workspaceId)`: idempotent by `(agent_id, name)`, `source_kind 'manual'`,
    `status 'active'`. Add one call in `seed.ts`. `server/test/eval-curated-set.test.ts`: counts by
    kind, unique names, each diff parses, and each expectation passes the same rule as
    `validateExpectation` (inside a parsed hunk + kept by `groundFindings`; implemented inline in the
    test to avoid a T4 dependency).
  - **ACs:** AC-56; enables AC-57 / AC-60f
  - **Module:** server · **Type:** backend
  - **Skills to use:** drizzle-orm-patterns, security, typescript-expert
  - **Owned paths:** `server/src/db/seed-eval-cases.ts`, `server/src/db/seed.ts`, `server/test/eval-curated-set.test.ts`
  - **Depends-on:** T1, T2
  - **Risk:** low
  - **Known gotchas:** existing seed rows must not change (e2e labels). Never use a live-looking key
    prefix (`sk_live_`).
  - **Acceptance:** `cd server && pnpm vitest run test/eval-curated-set.test.ts` green; `pnpm typecheck`
    green. Seed idempotency is asserted in T10's it-suite.

- **T6 — Client data layer + sidebar entry**
  - **Action:** `lib/hooks/eval.ts`:
    - Queries: cases, `useEvalRuns` (light), `useEvalRunStatus` (polls `/status` every 3 s while
      active; invalidates on terminal), `useEvalRunDetail` (only when enabled), `useEvalCompare`,
      `useEvalAgentSummary`, `useEvalDashboard`, and `useEvalCasePreview` (a GET query).
    - Mutations: create / patch / delete case, start run.
    - Keep `ApiError.status` / `code` / `details` so the UI can read 409 `existing_case_id` /
      `active_run_id`, 422 codes (incl. `validation_error` field paths) and 429.
    Export it from `lib/hooks/index.ts`. Add the `NAV` item in `vendor/ui/nav.ts` with a verified icon.
  - **ACs:** AC-43 (light polling), AC-49; data access for the rest
  - **Module:** client · **Type:** ui
  - **Skills to use:** next-best-practices, react-best-practices, frontend-architecture, typescript-expert
  - **Owned paths:** `client/src/lib/hooks/eval.ts`, `client/src/lib/hooks/index.ts`, `client/src/vendor/ui/nav.ts`
  - **Depends-on:** T1
  - **Risk:** low
  - **Known gotchas:** a runtime shared import breaks the Next build (client INSIGHTS 2026-11-28). A wrong
    icon name renders nothing (client INSIGHTS 2026-06-18).
  - **Acceptance:** `cd client && pnpm typecheck` green; `grep -n "^import {" client/src/lib/hooks/eval.ts | grep shared`
    returns nothing; `grep -n '"/eval"' client/src/vendor/ui/nav.ts` matches;
    `grep -n "/status" client/src/lib/hooks/eval.ts` matches the polling hook.

### Phase 3 — Server join ∥ client features (T7 ∥ T8 ∥ T9)

- **T7 — Eval service, background executor, routes, registration**
  - **Action:**
    - `service.ts`:
      - `preview(ws, findingId)`: 404 out of workspace; 422 `agent_missing` / `finding_undecided`; 409
        `{ existing_case_id }`; `deriveInputFromFinding` (422 with a reason); returns `EvalCaseDraft`
        with the head-SHA fields. Writes nothing.
      - `createCase(ws, agentId, body)`:
        - `source: 'finding'`: load the finding (workspace-scoped, must belong to this agent's review).
          **Re-check the decision**: `must_find` requires accepted, `must_not_flag` requires dismissed,
          else 422 `decision_changed`. **Re-derive the input server-side** (any client input was
          already stripped by the contract). Set provenance. Validate the expectation. Use `status`
          exactly as sent (default `draft`; never inferred active). Map a concurrent duplicate to 409
          `{ existing_case_id }`.
        - `source: 'manual'`: UTF-8 size check, parse, validate, `source_kind 'manual'`.
      - `updateCase`: AC-12 fields + explicit `status`. Activation requires a complete, valid
        expectation; bumps `updated_at`. The input of a case is immutable.
      - `deleteCase`, `listCases`, `getCase`.
      - `startRun`: `createRunWithSnapshot` with a `build` that makes `EvalAgentConfigSnapshot` from
        explicit field picks (no row spread; `output_schema` recorded as metadata) and the ordered
        skills `{id, name, version, body}`, and computes both hashes. Errors: 0 cases → 422
        `no_active_cases`, > 100 → 422 `too_many_cases`, both with no row. Returns 202 and fires
        `executor.execute(runId)` without awaiting it.
      - `getRunStatus`, `listRuns`, `getRunDetail`, `compare` (404 / 422 `different_agents`),
        `agentSummary`, `dashboard`, `sweepInterrupted`.
    - `executor.ts`:
      - Load the run's snapshots only. `container.llm(snapshot.provider)` throwing → `failRun('provider
        not configured: …')` before any case (AC-30).
      - Then `markRunning` and `PQueue({ concurrency: 2 })` over the snapshot. Per case:
        `parseUnifiedDiff(input.diff)` →
        `withTimeout(reviewFn({ systemPrompt, model, strategy, skills, diff, llm, task: EVAL_TASK_TEXT,
        prDescription: \`Title: ${meta.title ?? ''}\n\n${meta.body ?? ''}\` }), CASE_TIMEOUT_MS)`. There
        is no `repoMap`, `callers`, `intent`, `specs` or `memory`, and **no case name or notes anywhere
        in the request** (AC-26, AC-26a).
      - `scoreCase(snapshot, review.findings, dropped)`, then `recordCaseResult` (atomic with progress,
        AC-28).
      - A throw or timeout → an errored result with its reason and `cost_usd: null` (usage unknown;
        cross-review #11). A comment documents that the timed-out call is not cancelled and its late
        result is ignored.
      - At the end, `aggregateRun` → `finishRun`. The top-level catch → `failRun`.
      - Log only counts and durations, never diff text.
    - `routes.ts`:
      - The spec's API table plus `GET /eval-runs/:id/status` and `GET /agents/:id/eval-summary`.
        Register the static `/eval-runs/compare` (and `/status` sub-route ordering) **before**
        `/eval-runs/:id`.
      - Validation uses the app's handler (**422** `validation_error`; no eval-scoped override).
      - `POST /agents/:id/eval-runs` has `config.rateLimit` 5/min, keyed by the workspace from
        `getContext`.
      - `onReady` → `sweepInterrupted()`.
    - Register `eval` in `modules/index.ts`.
  - **ACs:** AC-6 (422 agent_missing), AC-7, AC-8, AC-9, AC-10, AC-11, AC-13, AC-13a, AC-13b, AC-14,
    AC-15, AC-18, AC-19, AC-22, AC-23, AC-23a, AC-25, AC-26, AC-26a, AC-27, AC-28, AC-29, AC-30, AC-38,
    AC-39, AC-41, AC-42, AC-43, AC-44, AC-45 … AC-48, AC-50, AC-51, AC-53, AC-63 … AC-70
  - **Module:** server · **Type:** backend
  - **Skills to use:** onion-architecture, fastify-best-practices, zod, security, typescript-expert
  - **Owned paths:** `server/src/modules/eval/{service,executor,routes}.ts`, `server/src/modules/index.ts`
  - **Depends-on:** T3, T4
  - **Risk:** high
  - **Known gotchas:** static routes before params (server INSIGHTS 2026-06-18). The rate limit is a no-op
    under `NODE_ENV=test` (server INSIGHTS 2026-12-06). `container.llm` throws `ConfigError` without a key,
    and injected `overrides.llm` skip that check. `MockLLMProvider` always costs 0.001. Routes must not
    import `db/schema`. Eval never writes `reviews`, `findings` or `agent_runs`. `assemblePrompt` appends
    `task` verbatim, so it must stay the constant. `tsx watch` may keep the old process (server INSIGHTS
    2026-12-06).
  - **Acceptance:** `cd server && pnpm typecheck && pnpm test` green;
    `grep -nE "repoMap|callers|intent|specs|memory|\.name|notes" server/src/modules/eval/executor.ts`
    shows no use in the `reviewFn` call (review the hits); `grep -n "EVAL_TASK_TEXT" server/src/modules/eval/executor.ts`
    matches; `grep -n "db/schema\|drizzle" server/src/modules/eval/{service,executor,routes}.ts` returns
    nothing. Seeded smoke is in T13.

- **T8 — Card action on both finding surfaces + EvalCaseModal (preview / edit, range highlight)**
  - **Action:**
    - `components/eval/EvalCaseModal/` (modes `fromFinding` and `edit`):
      - Editable AC-12 fields; the file is a select over the input's exact paths.
      - `RangeSnippet.tsx`: a small, self-contained read-only renderer of the selected file's hunks from
        `input.diff` that highlights the expected new-side range (`aria-label` "expected range
        L{start}–L{end}"). It does not change the shared diff-viewer.
      - Notices: `narrowed_to_file`; the **head-SHA mismatch warning showing both SHAs** (AC-13b), or
        "cannot confirm reviewed head".
      - Dismissed → the draft label with Save as draft / Confirm & save. Accepted → Save, which sends
        `status: 'active'` explicitly.
      - Nothing is sent before a save. The create body is `{ source: 'finding', source_finding_id,
        …fields, status }` and never `input`.
      - 422 field errors show inline (`aria-invalid` / `aria-describedby`); 422 `decision_changed` shows
        a banner. Focus trap, Esc, focus return. Plain-text rendering only.
    - FindingCard: optional `evalAction?: { agentId; existingCaseId } | null`. Absent → no button.
      Undecided → disabled with a described reason. Existing case → "Open eval case" →
      `/agents/:agentId?tab=evals&case=:id`. A 409 routes to the same link.
    - Wire **both** surfaces:
      - Findings panel: `ReviewRunAccordion` → `FindingsPanel`.
      - Compact Files-changed card: `DiffTab.tsx` `renderFinding` passes `evalAction` resolved from
        the finding's review `agent_id`, with existence from `useAgents()` and the existing case from
        `useEvalCases(agentId)`.
    - New namespace `client/messages/en/evalCase.json`.
    - Tests:
      - `FindingCard.test.tsx`: hidden / disabled / "Open eval case".
      - `EvalCaseModal.test.tsx`: no request before Save; the payload after editing each field contains
        no `input`; Save as draft → `draft`, Confirm → `active`; the head-SHA warning shows both SHAs;
        `RangeSnippet` marks exactly the expected lines; an inline 422 field error; `<img onerror>`
        renders literally.
      - `DiffTab.test.tsx`: extend to assert the compact card shows the action.
  - **ACs:** AC-6, AC-7, AC-8, AC-10, AC-11, AC-12, AC-13 (notice), AC-13b (UI), AC-15 (UI), NFR a11y
  - **Module:** client · **Type:** ui
  - **Skills to use:** frontend-architecture, react-best-practices, next-best-practices,
    react-testing-library, security, typescript-expert
  - **Owned paths:** `client/src/components/eval/EvalCaseModal/**`,
    `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/**`,
    `.../_components/FindingsPanel/FindingsPanel.tsx`,
    `.../_components/ReviewRunAccordion/ReviewRunAccordion.tsx`,
    `.../_components/DiffTab/DiffTab.tsx`, `.../_components/DiffTab/DiffTab.test.tsx`,
    `client/messages/en/evalCase.json`
  - **Depends-on:** T6
  - **Risk:** medium
  - **Known gotchas:** `user-event` is not installed, so use `fireEvent` (client INSIGHTS 2026-12-04).
    `Textarea` / `FormField` have no accessible name. Do not overwrite typed fields on `onSuccess`. Use
    per-side border longhands. Use the 3 contract severity levels. The shared diff viewer must not
    import route-local code (client INSIGHTS 2026-12-04), which is why `RangeSnippet` is separate.
    Existing DiffTab deep-link tests must stay green. Filter vitest by file name.
  - **Acceptance:** `cd client && pnpm vitest run FindingCard EvalCaseModal FindingsPanel ReviewRunAccordion DiffTab`
    green; `pnpm typecheck` green; `grep -rn "dangerouslySetInnerHTML" client/src/components/eval` returns nothing;
    `grep -n "input" client/src/components/eval/EvalCaseModal/helpers.ts` shows no `input` in the
    from-finding payload builder.

- **T9 — Shared eval components: metrics, history, compare, run-detail drawer, trend chart**
  - **Action:** Under `client/src/components/eval/`:
    - `MetricsStrip`: rates plus **counts beside every rate** (scored, errored, TP, FP, unlabelled).
      The precision label has a tooltip "labelled-location proxy: only labelled locations are judged"
      (AC-36a). Deltas use sign + arrow text. Null → "—".
    - `PromptVersionLabel`.
    - `RunStatusBadge`: `done/total` in an `aria-live="polite"` region; failed reason.
    - `RunHistoryTable`: light rows; load more; named checkboxes; Compare only at exactly 2; a row
      click opens the drawer.
    - `RunDetailDrawer` (AC-43a): `useEvalRunDetail`; per-case outcome, error reasons, kept findings,
      dropped findings with drop reasons, matched / duplicate / unlabelled findings, per-case cost
      (`formatCost`), "case deleted" marker, partial-run banner "N scored · M errored". Focus trap + Esc.
    - `CompareRunsModal`: per-run model / prompt / dataset / cost; deltas; dataset warning with ids;
      not-done → no deltas; a partial-run notice that keeps deltas; skills diff; flipped cases;
      `PromptLineDiff`.
    - `PromptLineDiff`: local LCS.
    - `TrendChart`: **built on `recharts` directly** (`LineChart`, `Tooltip`, `ReferenceLine`). Recall /
      precision / grounding per done run. The tooltip shows model, prompt version label, dataset version,
      cost and trials. A `ReferenceLine` marks each dataset change, with series split into separate
      segments (`connectNulls={false}` + a null gap point) so points are never joined across a dataset
      change (AC-54).
    - `helpers.ts`: `splitSeriesByDataset`, `kpiDelta(latest, previousSameDataset)` using the server
      summary (AC-53).
    - `index.ts`.
    Extend `client/messages/en/eval.json` with every key T9 / T11 need. Tests:
    `RunHistoryTable.test.tsx`, `CompareRunsModal.test.tsx`, `RunDetailDrawer.test.tsx` (a fixture with
    each result kind: passed, failed, errored with a reason, dropped with a reason, duplicate,
    unlabelled, case deleted, partial banner), `MetricsStrip.test.tsx` (proxy tooltip text + counts),
    `TrendChart.test.tsx` (marker + tooltip content via the rendered legend / tooltip formatter output),
    `helpers.test.ts`.
  - **ACs:** AC-36a, AC-41, AC-42, AC-43, AC-43a, AC-44 … AC-47, AC-53, AC-54, NFR a11y
  - **Module:** client · **Type:** ui
  - **Skills to use:** frontend-architecture, react-best-practices, next-best-practices,
    react-testing-library, typescript-expert
  - **Owned paths:** `client/src/components/eval/{MetricsStrip,PromptVersionLabel,RunStatusBadge,RunHistoryTable,RunDetailDrawer,CompareRunsModal,PromptLineDiff,TrendChart}/**`,
    `client/src/components/eval/helpers.ts`, `client/src/components/eval/helpers.test.ts`,
    `client/src/components/eval/index.ts`, `client/messages/en/eval.json`
  - **Depends-on:** T6
  - **Risk:** medium
  - **Known gotchas:** use `formatCost`, never `toFixed` (client INSIGHTS 2026-11-29). recharts in jsdom has
    zero size, so wrap it in a fixed-size container or test the formatter / legend text rather than
    geometry. Do not edit the vendored chart. Keep components ≤ ~200 lines. Never fetch detail while
    polling.
  - **Acceptance:** `cd client && pnpm vitest run RunHistoryTable CompareRunsModal RunDetailDrawer MetricsStrip TrendChart helpers`
    green; `pnpm typecheck` green; `eval.json` parses with `JSON.parse`.

### Phase 4 — Verification suite ∥ client pages (T10 ∥ T11)

- **T10 — Hermetic server suite, `verify:l06`, separate `verify:l06:it`, sensitivity script + doc**
  - **Action:** `server/test/helpers/eval-fakes.ts`: an in-memory `EvalRepository`, a scripted
    `LLMProvider` (per-call output, configurable `costUsd` incl. `null`, a call counter, throw / delay /
    **gate**, and capture of the assembled messages). Hermetic tests:
    - `eval-snapshot.test.ts`:
      - AC-27 / AC-60c: mutate the live case, prompt and skill during the first call; the run uses the
        originals.
      - AC-26: the prompt has no repo-map / callers / intent / project-context section.
      - AC-26a: the prompt contains neither the case name nor the notes, the task equals
        `EVAL_TASK_TEXT`, and the PR title appears only inside the untrusted-wrapped PR-description
        section.
      - **AC-28 named:** with the provider gated after case 1, the run status is `running`, 1 result is
        persisted and `progress.done === 1`, before release.
    - `eval-sensitivity-proxy.test.ts` (AC-60f): good / noisy / empty over `CURATED_EVAL_CASES` through
      the real `reviewPullRequest`. Assertions are labelled as **precision proxy** (`it('precision proxy
      drops ≥ 10 pp with noisy output')`).
    - `eval-case-input.test.ts`:
      - AC-13: large → narrowed; oversized → refused; a multibyte diff over 512 KiB in UTF-8 but
        under it in UTF-16 → refused; empty → refused.
      - AC-13b: mismatch flag with both SHAs.
      - AC-14: wrong file; a range off-hunk; a removed line; a range inside the declared header but
        outside the parsed lines → rejected with the field name.
      - AC-16: replay with git / GitHub stubs that throw.
    - `eval-routes.test.ts` (Fastify inject, fake container + repo):
      - Preview and case creation: AC-8 (no write), AC-9 / AC-10. **AC-13a named:** a forged `input`
        on a finding create → stored input equals the server-derived one; PATCH with `input` → 422;
        decision flipped after preview → 422 `decision_changed`. AC-11: create without `status` →
        `draft`; only PATCH `status: 'active'` activates. AC-15: 409 `existing_case_id`, incl. a
        simulated unique violation.
      - **AC-18 named:** PATCH with an off-hunk range → 422 naming `start_line`; a valid PATCH →
        `updated_at` strictly greater.
      - Run lifecycle: AC-22 (202), AC-29 (no row), AC-30 (no key → failed, 0 calls), AC-38, AC-39
        (failed with counts present).
      - AC-42: an errored case with unknown cost → run `cost_usd` null.
      - AC-43: `/status` and list payloads have no `input`, `cases_snapshot` or findings keys.
      - Access and limits:
        - AC-48; AC-63 (a second-workspace id → 404 on every route).
        - AC-64: bad uuid / 121-char name / NUL / multibyte-oversize diff → **422** with the field
          path; mass-assignment keys stripped.
        - AC-65; AC-66 (limiter registered: 6th → 429; second start → 409 `active_run_id`); AC-67.
      - AC-68 (service sweep).
    - `eval.it.test.ts` (testcontainers, run **only** by `verify:l06:it`, `describe.skip` without
      Docker):
      - **AC-4 upgrade:** template row before 0015 (raw-insert fallback allowed) → `draft`, excluded
        from runs.
      - **AC-1 / AC-2 named round-trip:** every persisted case and completed-run field read back
        through the API equals what was written (field-by-field `toEqual` on the full contract objects).
      - AC-3: one result per snapshotted case.
      - **AC-19 / cross-review #6:** delete a case before and after its result is written mid-run →
        the run completes and results keep `frozen_case_id`.
      - **AC-23a:** two workspaces, where workspace B's skill is linked to A's agent by id → the
        snapshot excludes it. A concurrent prompt + skill edit lands fully in or fully out of the
        snapshot.
      - AC-28 against Postgres (poll mid-run).
      - AC-56: seed twice → same count.
      - AC-66: two simultaneous starts → exactly one 202 and one 409 via the real unique index.
      - AC-69, AC-70.
      - **AC-68 named on real app boot:** insert a `running` run, `buildApp()` + `ready()` → the run is
        `failed` / `interrupted` with its results kept.
    - `server/package.json`:
      - `"verify:l06": "vitest run test/eval-scoring.test.ts test/eval-versioning.test.ts
        test/eval-compare.test.ts test/eval-contract-parity.test.ts test/eval-curated-set.test.ts
        test/eval-case-input.test.ts test/eval-snapshot.test.ts test/eval-sensitivity-proxy.test.ts
        test/eval-routes.test.ts"`. It is **hermetic** and never lists the it-file.
      - `"verify:l06:it": "vitest run test/eval.it.test.ts"`.
    - `server/scripts/eval-sensitivity.ts` (`pnpm tsx scripts/eval-sensitivity.ts --agent "Security
      Reviewer" [--api …] [--dry-run]`):
      - It reads the agent and saves the **exact** pre-test `system_prompt`.
      - For each of baseline / changed / bad it calls **`PUT /agents/:id`** with the full update body
        the agents route expects (`server/src/modules/agents/routes.ts:110`), then POST eval-runs and
        polls `/eval-runs/:id/status` until terminal.
      - It prints run ids, model, dataset version, prompt versions and metrics, plus deltas run1→run3
        and run1→run2.
      - In `finally` it `PUT`s the saved prompt back and asserts the re-read prompt equals the saved one
        byte-for-byte.
      - `--dry-run` sends no requests.
    - `docs/evals/sensitivity.md`: procedure, the three prompts verbatim, the expected direction
      (AC-57) and the same-model / same-dataset check (AC-58), §Limits (timeouts not cancelled; review
      head SHA approximated by `last_reviewed_sha`; `output_schema` is metadata; precision is a
      labelled-location proxy; no full hunk-grammar validation), and an empty results table **to be
      filled by T13** (not by this task).
    - Run `engineering-insights` for `server/INSIGHTS.md`.
  - **ACs:** AC-1, AC-2, AC-3, AC-4, AC-8 … AC-19 (API), AC-22, AC-23a, AC-26, AC-26a, AC-27, AC-28,
    AC-29, AC-30, AC-38, AC-39, AC-42, AC-43, AC-48, AC-56, AC-57 / AC-58 (procedure + script), AC-59,
    AC-60c, AC-60f, AC-61, AC-62, AC-63 … AC-70
  - **Module:** server (+ docs) · **Type:** backend (tests)
  - **Skills to use:** fastify-best-practices, drizzle-orm-patterns, zod, security, typescript-expert, engineering-insights
  - **Owned paths:** `server/test/helpers/eval-fakes.ts`, `server/test/eval-snapshot.test.ts`,
    `server/test/eval-sensitivity-proxy.test.ts`, `server/test/eval-case-input.test.ts`,
    `server/test/eval-routes.test.ts`, `server/test/eval.it.test.ts`, `server/package.json` (scripts
    only), `server/scripts/eval-sensitivity.ts`, `docs/evals/sensitivity.md`, `server/INSIGHTS.md`
  - **Depends-on:** T5, T7
  - **Risk:** medium
  - **Known gotchas:** `pnpm test -- <name>` does not filter (server INSIGHTS 2026-12-06). Register the
    rate limiter in the test. Hermetic files must not end in `.it.test.ts`. `pnpm test` (plain `vitest
    run`) still includes the it-file, which skips without Docker, which is fine. Editing scripts does not
    touch the lockfile. Check the `PUT /agents/:id` body schema before scripting it (it may require the
    full agent config, not just the prompt).
  - **Acceptance:** with no keys, network off and Docker stopped: `cd server && time pnpm verify:l06`
    exits 0 in < 60 s and Postgres / testcontainers are never touched (no `startPg` import reachable from
    the listed files: `grep -l "helpers/pg" $(the listed files)` returns nothing); with Docker:
    `pnpm verify:l06:it` green, and without Docker it reports skipped; `pnpm test && pnpm typecheck`
    green; `pnpm tsx scripts/eval-sensitivity.ts --dry-run` exits 0; `grep -n "method: 'PUT'\|PUT" server/scripts/eval-sensitivity.ts`
    matches and `grep -n "PATCH" server/scripts/eval-sensitivity.ts` returns nothing.

- **T11 — Client pages: Evals tab, Eval Dashboard, per-agent eval page**
  - **Action:**
    - AgentEditor: `TABS` + `VALID_TABS` + the `agents.json` label.
    - `EvalsTab/`:
      - `MetricsStrip` from `useEvalAgentSummary().latest_done`.
      - Case rows: kind, severity / category, status (`draft` / `active` / "needs expectation"),
        outcome + "expected N, got M" / never run, a "from finding" vs "manual" provenance tag.
      - Edit (modal) and delete (`ConfirmModal`); `?case=` opens the modal.
      - "Run all evals (N)", disabled with a hint at 0; 409 / 429 inline; live `RunStatusBadge` via
        `useEvalRunStatus`.
      - `RunHistoryTable` + `RunDetailDrawer` + `CompareRunsModal`; "View full dashboard →".
    - `app/eval/page.tsx` + `_components/`: agent rows from `latest_done` (not the latest status) +
      sparkline, row → `/eval/<agentId>`; 20 recent runs with statuses / reasons; empty state.
    - `app/eval/[agentId]/page.tsx`: header + Run eval; KPI cards with `kpiDelta(latest_done,
      previous_same_dataset_done)` and the "no comparable run" reason; `TrendChart` over
      `summary.trend`; history + drawer + compare.
    - Append missing `eval.json` keys.
    - Tests: `EvalsTab.test.tsx`, `AgentEditor.test.tsx` (`?tab=evals`), dashboard components (rows use
      `latest_done` even when the latest run is failed or running), a nav highlight test.
    - Run `engineering-insights` for `client/INSIGHTS.md`.
  - **ACs:** AC-15 (target), AC-17, AC-19 (UI), AC-25 (label), AC-29 (UI), AC-36a (surfaced), AC-40,
    AC-41, AC-43, AC-43a (entry points), AC-44, AC-49 … AC-54
  - **Module:** client · **Type:** ui
  - **Skills to use:** frontend-architecture, next-best-practices, react-best-practices,
    react-testing-library, typescript-expert, engineering-insights
  - **Owned paths:** `client/src/app/agents/[id]/page.tsx`,
    `client/src/app/agents/[id]/_components/AgentEditor/{AgentEditor.tsx,AgentEditor.test.tsx,constants.ts}`,
    `client/src/app/agents/[id]/_components/AgentEditor/_components/EvalsTab/**`, `client/src/app/eval/**`,
    `client/messages/en/agents.json`, `client/messages/en/eval.json` (append only, after T9),
    `client/src/components/app-shell/*.test.tsx` (new nav test only), `client/INSIGHTS.md`
  - **Depends-on:** T8, T9
  - **Risk:** medium
  - **Known gotchas:** `TABS` and `VALID_TABS` must both change (client INSIGHTS 2026-06-18).
    `useSearchParams` needs Suspense or the existing page pattern. Tests can pass while the build breaks,
    so run `pnpm build`. Do not share one `.next` between two dev servers.
  - **Acceptance:** `cd client && pnpm vitest run EvalsTab AgentEditor AgentEvalTable RecentRunsTable EmptyEvalState`
    green; `pnpm test && pnpm typecheck && pnpm build` green. Seeded click-through is in T13.

### Phase 5 — Optional: manual Case Editor (P3, skippable)

- **T12 — Manual Case Editor (paste diff) + JSON expectation view**
  - **Action:**
    - Add a `manual` mode to `EvalCaseModal`: pasted diff with a client UTF-8 size check, PR title /
      body, kind / file / range, and `{ source: 'manual', input, … }`.
    - Add a JSON expectation view with `valid JSON` / `invalid JSON`; Save stays disabled while it is
      invalid (local guard, no runtime shared import).
    - Add a **New eval case** button to `EvalsTab`.
    - Tests: `EvalCaseModal.test.tsx` (manual payload; invalid JSON disables Save). In
      `eval-routes.test.ts`, add: a manual create → 201 with `source_kind 'manual'`; a manual diff over
      the UTF-8 limit → 422; a range off-hunk → 422.
  - **ACs:** AC-20, AC-21, AC-40 ("New eval case")
  - **Module:** client (+ server test cases) · **Type:** ui
  - **Skills to use:** react-best-practices, frontend-architecture, react-testing-library, zod, typescript-expert
  - **Owned paths:** `client/src/components/eval/EvalCaseModal/**`,
    `client/src/app/agents/[id]/_components/AgentEditor/_components/EvalsTab/EvalsTab.tsx`,
    `server/test/eval-routes.test.ts` (append)
  - **Depends-on:** T7, T10, T11
  - **Risk:** low
  - **Known gotchas:** render the pasted diff as plain text; no runtime Zod from shared in the client.
  - **Acceptance:** `cd client && pnpm vitest run EvalCaseModal EvalsTab` green;
    `cd server && pnpm vitest run test/eval-routes.test.ts` green; typecheck green in both.

### Phase 6 — Final join: seeded smoke + real sensitivity runs

- **T13 — Seeded end-to-end smoke and the three real sensitivity runs (manual, needs a model)**
  - **Action:** On `./scripts/dev.sh` with a fresh `pnpm db:migrate && pnpm db:seed` and a provider key:
    - Check that `curl -s localhost:3001/agents/<security id>/eval-cases | jq length` is ≥ 8.
    - Click through:
      - Sidebar Eval Dashboard → `/eval` lists the Security Reviewer.
      - `/agents/<id>?tab=evals` → Run all evals → the status updates live → done → the run drawer shows
        per-case results.
      - Accept a finding on a PR → Turn into eval case (from the findings panel **and** Files changed) →
        the preview shows the head SHAs and the range highlight → Save.
      - Dismiss one → Save as draft → Confirm.
    - Run `pnpm tsx scripts/eval-sensitivity.ts --agent "Security Reviewer"` and fill
      `docs/evals/sensitivity.md` §Results with the three run ids, model, dataset version (equal across
      runs), prompt versions, recall / precision proxy / grounding, the deltas, a Compare screenshot of
      run 1 vs run 3, and the confirmation that the prompt was restored exactly.
    - If AC-57's direction or threshold is not met, record the numbers truthfully and flag it to the
      coordinator. Do not tune the prompts to fit.
    - Paste the results table into the PR description.
  - **ACs:** AC-57, AC-58 (evidence); seeded smoke for AC-6 … AC-56 surfaces
  - **Module:** docs (+ manual run) · **Type:** e2e (manual)
  - **Skills to use:** engineering-insights (only if something new turns up)
  - **Owned paths:** `docs/evals/sensitivity.md` (§Results only), `docs/evals/sensitivity-compare.png`
  - **Depends-on:** T5, T7, T10, T11 (and T12 if it was started)
  - **Risk:** medium (needs a funded key; LLM variance)
  - **Known gotchas:** keys in `server/.env` are read only at startup (server INSIGHTS 2026-11-28). The
    PR detail must be opened before a review so `pr_files` exist. Keep the model fixed across the three runs.
  - **Acceptance:** `docs/evals/sensitivity.md` §Results lists three real run ids with equal model and
    `dataset_version` and differing `prompt_version`; the deltas are recorded; the screenshot file exists;
    the agent's prompt after the script equals the pre-test prompt (the script's final assertion printed "restored: exact").

## Traceability (AC → task)
| AC | Task(s) | AC | Task(s) | AC | Task(s) |
|---|---|---|---|---|---|
| 1, 2 | T1, T2, T10 (it round-trip) | 26, 26a | T7, T10 | 48 | T7, T10 |
| 3 | T1, T2, T4, T10 | 27 | T7, T10 | 49 | T6, T11 |
| 4 | T2, T4, T10 | 28 | T4, T7, T10 (named) | 50, 51 | T4, T7, T11 |
| 5 | T2 | 29 | T7, T10, T11 | 52 | T11 |
| 6, 7 | T7, T8 | 30 | T7, T10 | 53, 54 | T4, T9, T11 |
| 8 | T7, T8, T10 | 31–37 | T3 | 55 | out of scope |
| 9, 10, 11 | T7, T8, T10 | 36a | T9, T11 | 56 | T5, T10, T13 |
| 12 | T8 | 38, 39 | T3, T7, T10 | 57, 58 | T10 (procedure/script), T13 (real runs) |
| 13 | T4, T7, T8, T10 | 40 | T11 (T12: New case) | 59, 60, 62 | T1, T3, T10 |
| 13a | T1, T4, T7, T8, T10 | 41, 42 | T3, T7, T9 | 61 | T10 (`verify:l06:it`) |
| 13b | T4, T7, T8, T10 | 43 | T4, T6, T9, T11 | 63–67 | T7, T10 (64 also T1) |
| 14, 16 | T4, T7, T10 | 43a | T9, T11 | 68 | T4, T7, T10 (boot, named) |
| 15 | T2, T4, T7, T8, T11 | 44 | T4, T9, T11 | 69, 70 | T2, T10 |
| 17, 18, 19 | T4, T7, T10, T11 | 45, 46, 47 | T3, T7, T9 | 20, 21 | T12 (optional) |
| 22–25, 23a | T3, T4, T7, T10 | | | | |

## Testing strategy
- Contracts / parity: `cd server && pnpm vitest run test/contracts.test.ts test/eval-contract-parity.test.ts`.
- Pure core: `pnpm vitest run test/eval-scoring.test.ts test/eval-versioning.test.ts test/eval-compare.test.ts`.
- Hermetic gate: `cd server && pnpm verify:l06` (no key, network, Docker or Postgres; < 60 s).
- Integration (separate): `cd server && pnpm verify:l06:it` (Docker; skipped otherwise).
- Server regression: `pnpm test && pnpm typecheck`. reviewer-core: `cd reviewer-core && npm test`
  (no-regression only).
- Client: `cd client && pnpm vitest run FindingCard EvalCaseModal DiffTab RunHistoryTable RunDetailDrawer CompareRunsModal MetricsStrip TrendChart EvalsTab AgentEditor`,
  then `pnpm test && pnpm typecheck && pnpm build`.
- Final join (T13): seeded smoke + three real sensitivity runs recorded in `docs/evals/sensitivity.md`.

## Risks & mitigations
- drizzle-kit prompt / destructive diff → additive-only schema; grep for `DROP|RENAME`.
- Mixed-revision snapshot → one REPEATABLE READ transaction; the concurrent-edit it-test.
- Cross-workspace skill bodies sent to a provider → workspace-scoped snapshot joins and a two-workspace
  it-test. The link-write gap is pre-existing and flagged (Rec).
- Case deleted mid-run → results keyed by `frozen_case_id` without an FK; atomic result + progress.
- Client-forged input / provenance → server-derived input, immutable source fields, a strict patch
  schema, decision re-check, explicit activation.
- Wrong input vs what the agent reviewed → head-SHA warning based on `last_reviewed_sha` (an
  approximation; documented limit).
- Prompt injection / replay leakage → fixed task text, PR meta only via the engine's untrusted framing,
  case name / notes never sent.
- Timeout does not cancel the provider call → documented limit. Errored usage is unknown, so the run
  cost is null rather than a partial figure.
- Heavy polling payloads → `/status` light projection; detail fetched only for the drawer, without diffs.
- Read latency at scale not measured → indexed queries; p95 measurement deferred (cross-review #13).
- `verify:l06` silently needs Docker → the it-suite is a separate script; T10's acceptance greps that no
  listed file reaches the pg helper.
- Sensitivity script corrupts the agent → `PUT` with a byte-exact restore in `finally`, asserted by re-read.
- Spec AC-64 still says 400 → plan follows the 422 decision; coordinator to align the spec text.

## Red-flags check
- [x] Every requirement maps to a task (traceability; AC-55 out of scope; AC-20/21 optional T12)
- [x] No specification was authored or edited; the AC-64 wording drift is flagged, not fixed
- [x] Execution mode is recorded and the plan is shaped for it (one schedule, each task started once)
- [x] Dependencies form a DAG (T10 → T12, T5/T7/T10/T11 → T13 added)
- [x] (multi-agent) Concurrent tasks have non-overlapping owned paths (wave 3 {T4, T8, T9}; wave 4 {T7, T8, T9}; wave 5 {T10, T11}: T8 owns `DiffTab.tsx` / `DiffTab.test.tsx`, nobody else does; `eval.json` T9 → T11; `EvalCaseModal` T8 → T12; `eval-routes.test.ts` T10 → T12; `sensitivity.md` T10 → T13)
- [x] Every Acceptance is measurable
- [x] Existing shared contract edits (`knowledge.ts`, `eval-ci.ts`, `index.ts`) and the vendored `nav.ts` edit are called out
