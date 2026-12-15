# Eval Pipeline — cross-model review (Codex) of spec + plan

Reviewer: Codex CLI (read-only) over `specs/eval-pipeline.md` and `docs/plans/eval-pipeline.md`, before any code.
Raw findings are summarised; the handling column is the decision taken before `run-plan`.

| # | Sev | Finding | Handling |
|---|-----|---------|----------|
| 1 | blocker | Case input read from mutable `pr_files`; review-time diff not persisted | **Accepted (scoped).** Input is derived **server-side** at case-creation time from the stored PR diff and frozen in the case (immutable after save). The preview shows the PR head SHA; if it differs from the review's head SHA the preview warns. Persisting every review's exact input is out of scope — documented as a limit. |
| 2 | blocker | Snapshot reads of cases / agent / skills can mix revisions | **Accepted.** One `REPEATABLE READ` transaction reads cases + agent + skills; skills ordered by a stable tie-breaker. |
| 3 | blocker | Linked skills joined by id only → could snapshot another workspace's skill | **Accepted.** Every snapshot join is workspace-scoped; test with two workspaces. (Link-write validation in the agents module is pre-existing — noted, not changed here.) |
| 4 | blocker | Sensitivity evidence optional; script uses `PATCH` but API is `PUT` | **Accepted.** Script uses `PUT` and restores the exact pre-test prompt. Three real runs are executed after implementation and recorded with run ids, model, dataset version and deltas in `docs/evals/sensitivity.md`. |
| 5 | major | Legacy template rows stranded / upgrade test bypassable | **Partially accepted.** Legacy rows become `draft` and are excluded from runs (AC-4); no ownership-repair flow (the template table holds no product data). Upgrade test keeps the raw-insert fallback. |
| 6 | major | Deleting a case mid-run breaks result FK | **Accepted.** Results keyed by `(run_id, frozen_case_id)`; no FK to the live case; result + progress written atomically. |
| 7 | major | Create contract lets client-supplied input be authoritative | **Accepted.** Sourced input/provenance derived server-side and immutable; finding decision re-checked; activation explicit; duplicate source → `409` with existing id. |
| 8 | major | Size limit counts UTF-16 units; malformed hunks | **Partially accepted.** Limit enforced in UTF-8 bytes; range must lie inside parsed hunks. Full hunk-grammar validation deferred. |
| 9 | major | `a/`/`b/` stripping can conflate paths | **Accepted.** Exact path first; prefix-stripped alias only when it resolves uniquely against the case's parsed file set. |
| 10 | major | Case name / PR title enter the task prompt unframed; name not in dataset hash | **Accepted.** Fixed task text; PR title passed only through the engine's untrusted framing; case name never sent to the model. |
| 11 | major | Timeouts don't cancel provider calls; partial cost reported as known | **Partially accepted.** Cost is `null` when any billable usage is unknown. True provider cancellation deferred — documented limit. |
| 12 | major | No run-detail view (errors, dropped citations, unlabelled findings) | **Accepted.** Run detail drawer with per-case results; partial runs show scored/errored counts. |
| 13 | major | Polling full run detail ships huge diffs; dashboard lookups; chart tooltip | **Accepted (scoped).** Lightweight progress/list projection without diffs; explicit latest-done query; chart tooltip with model/prompt/dataset version/cost. p95 measurement not done. |
| 14 | major | App maps Zod errors to `422`, spec says `400` | **Rejected → spec amended** to follow the app convention (`422`). Workspace/unique-index behaviour covered by the optional Postgres integration test. |
| 15 | major | `verify:l06` not hermetic if it starts Docker | **Accepted.** `verify:l06` is hermetic; the testcontainers suite is a separate `verify:l06:it` (skips without Docker). |
| 16 | major | Action missing on compact Files-changed cards; no range highlight | **Accepted (scoped).** Button on both card surfaces; preview highlights the expected range in a read-only diff snippet. |
| 17 | major | Some mapped ACs lack assertions (round-trip, `updated_at`, boot cleanup) | **Accepted.** Named assertions added to T10. |
| 18 | minor | Precision is a labelled-location proxy | **Accepted.** Stated in spec + UI tooltip; counts shown next to rates. |
| 19 | minor | DAG misses T10→T12, T5→T7/T11 smoke edges | **Accepted.** Seeded smoke moved to a final join; edges added. |
