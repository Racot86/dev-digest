# Spec: Eval Pipeline — regression set for review agents   |   Spec ID: SPEC-2026-12-08-eval-pipeline   |   Status: draft
Supersedes: none

> **File name note.** The repo convention is `YYYY-MM-DD-<slug>.md`, but the HW6 assignment
> requires this exact path (`specs/eval-pipeline.md`), and `verify:l06` checks for it. The Spec ID
> still follows the convention.

## Problem & why

A user who changes a review agent's **system prompt**, **model**, or **linked skills** cannot
tell today whether the agent got better or worse. The only signal is a new live review on a
real PR, which may differ, may cost money, and is never compared with the previous review.
Accept/dismiss decisions on findings are the ground truth the product already collects
(the `findings.ts` module comment says "These decisions are the dataset later milestones build
on (eval cases from accept/dismiss …)"), but nothing turns them into a repeatable test.

The **Eval Pipeline** turns accepted and dismissed findings into **eval cases** that are
stored in Postgres next to their source findings. It runs an agent over a **frozen
snapshot** of those cases and scores the output **mechanically** (same file plus overlapping
line range, with no LLM judge). Each run is kept with its model, prompt version, dataset
version, config snapshot and cost, so the user can compare two configurations side by side.

Grounding notes from reading the code (2026-12-08):

- **Template tables exist but nothing uses them.** `eval_cases` (owner_kind `skill|agent`,
  `input_diff`, `input_files`, `input_meta`, `expected_output`, `notes`) and a per-case
  `eval_runs` table (`case_id`, `pass`, `recall`, `precision`, `citation_accuracy`, `cost_usd`)
  are defined in the server schema. No route, service or seed reads or writes them. The
  run-level model this spec needs (one run over many cases) must arrive through a **new
  migration**. Applied migrations are never edited (root `CLAUDE.md`, *Do not touch*).
- **Template contracts exist** (`EvalCase`, `EvalRun`, `EvalPerTrace`, `EvalCaseInput`,
  `EvalRunRecord`, `EvalDashboard`, `EvalTrendPoint`), split across two vendored contract
  files. **Both files already differ between the server and client copies today**
  (`knowledge.ts`: comments plus the missing `AgentVersionConfig`/`AgentVersion` in the client;
  `eval-ci.ts`: differs). The contract-parity check this spec requires cannot pass until
  those files match. `trace.ts` and `productionize.ts` also drift, but they are outside this
  feature (see Open questions).
- **The engine already separates grounded from ungrounded findings.** `reviewPullRequest`
  returns `review.findings` (kept by the mandatory `groundFindings` gate) and `dropped`
  (each with a reason), plus `tokensIn/tokensOut/costUsd`. A finding is grounded when its
  file is in the diff **and** its range meets a new-side hunk line. The full-file kinds
  (`secret_leak`, `lethal_trifecta`, `phantom`, `hook`) only need the file to be present.
  Eval can therefore get the grounding pass rate and the invalid-citation count without
  any extra model call.
- **A live review pulls in context that cannot be replayed.** It loads repo-intel callers,
  the repo map and rank note, the computed intent, linked skills, attached docs and the PR body.
  The repo-intel and intent context need the cloned repo or an LLM call. An eval case is
  replayed from a stored diff without GitHub, so eval runs use a **diff-only context**
  (see AC-26 and Limits).
- **Agent versioning skips skill edits.** `agents.version` and `agent_versions` snapshot
  the agent config, including linked skill **ids**. A skill body edit does not bump the
  agent version, so the prompt version has to be a content hash of the system prompt plus
  the linked skill bodies, not `agents.version`.
- **Accept and dismiss exclude each other.** Accepting sets `accepted_at` and clears
  `dismissed_at` (and the reverse). A finding is accepted, dismissed, or undecided.
- **The client has partial scaffolding.** It has an `eval` i18n namespace (dashboard, case
  editor and evals-tab strings), a sidebar label `shell.nav.eval = "Eval Dashboard"`, and
  `activeKeyFor` maps `/eval*` to the `eval` key. There is no `NAV` entry and no Evals tab
  yet (`TABS` has config/skills/context).

Insights that constrain this design:

- *server/INSIGHTS* — The two vendored contract copies are hand-maintained and must change
  in lock-step (2026-06-14). This is the reason for the parity check (AC-60d).
- *server/INSIGHTS* — An empty diff does not fail a review: the model "approves" it with
  score 100. An eval case with an empty or unparseable diff therefore has to be rejected at
  save time (AC-13), otherwise it scores silently.
- *server/INSIGHTS* — Adding a required field to a contract breaks inline fixtures in
  `server/test/contracts.test.ts`. Contract changes must update those fixtures.
- *server/INSIGHTS* — Per-route `config.rateLimit` is a no-op under `NODE_ENV=test`, so
  route tests must register the limiter themselves to prove AC-66.
- *reviewer-core/INSIGHTS* — A finding about removed code must anchor on a surviving new-side
  line, or grounding drops it. Expectations must target new-side lines (AC-14, Limits).
- *reviewer-core/INSIGHTS* — `costUsd` is `null` if any call was unpriced (no partial sum).
  Run cost must keep that convention (AC-42).
- *reviewer-core/INSIGHTS* — `MockLLMProvider` always reports cost 0.001, so the model-free
  tests need a scripted inline provider (AC-60f).
- *client/INSIGHTS* — Adding an AgentEditor tab means updating both `TABS` and `VALID_TABS`.
  Missing one silently redirects to `config` (AC-40).
- *client/INSIGHTS* — `formatCost(null)` shows "—" and `formatCost(0)` shows "$0.00". Run
  cost shows missing and zero differently (AC-42).
- *client/INSIGHTS* — Runtime values cannot be imported from `@devdigest/shared` in client
  code (the Next build breaks), so client enums must be local literals.
- *client/INSIGHTS* — Severity UI must use the three contract levels, not the four UI tokens.
  This applies to the optional expectation severity (AC-9).

## Goals / Non-goals

- Goal: **Eval cases** owned by an agent, each with one mechanical expectation (`must_find` |
  `must_not_flag` on `file` + `[start_line, end_line]`) and an input snapshot that can be
  replayed without GitHub.
- Goal: **Turn into eval case** on a finding card: accepted creates `must_find`, dismissed
  creates a **draft** `must_not_flag` that the user confirms. The user always sees a
  **preview they can edit before anything is saved**.
- Goal: View, edit and delete cases in the agent's **Evals** tab.
- Goal: `POST /agents/:id/eval-runs` freezes the active cases and the agent config at start,
  runs the real review engine on each stored diff, and scores the output with a **pure,
  LLM-free** function.
- Goal: Per-run **recall, precision, grounding pass rate, invalid-citation count**, plus
  model, prompt version, dataset version, config snapshot, cost, tokens and duration.
- Goal: **Run history** and **compare two runs** (metric deltas, version and cost of each,
  system-prompt diff, and a warning when the datasets differ).
- Goal: An **Eval Dashboard** in the left sidebar with every agent's latest metrics and the
  recent runs, with statuses, across agents.
- Goal: A **curated, seeded set of ≥ 8 cases** and a documented **sensitivity test**
  (baseline → changed prompt → deliberately bad prompt).
- Goal: `cd server && pnpm verify:l06`, which runs without a model call or API key.
- Non-goal: **LLM-as-judge** or any rating of explanation quality. Such a metric could come
  later, but it would be **separate** and never feed mechanical recall or precision.
- Non-goal: Eval cases owned by **skills** (design image 7, the skill editor Evals tab) and
  file-based skill evals under `evals/skills/<skill>/` (the optional extra in the assignment).
  The schema keeps `owner_kind` so this can be added later. Nothing in this spec writes
  `owner_kind = skill`.
- Non-goal: **"Promote vN"** from the compare modal (design image 4), i.e. rolling an agent's
  config back or forward from a run. Compare is read-only.
- Non-goal: Repo-intel, memory, attached-doc and intent context in eval runs (diff-only
  replay; see Limits).
- Non-goal: Multiple trials per case, or variance and confidence intervals. One trial per
  case per run; `trials = 1` is recorded.
- Non-goal: A per-run model override. To evaluate another model, the user changes the
  agent's model and runs again.
- Non-goal: Deleting runs, exporting cases or runs, and cross-workspace sharing.
- Non-goal: A CI gate or pre-push hook (the optional "hard gate before push" in the
  assignment).
- Non-goal: Changing how live PR reviews run, ground or persist findings. This includes
  persisting each review's exact input for byte-exact replay (Limit 14).
- Non-goal (deferred): true provider-call cancellation on timeout (Limit 12), full unified-diff
  hunk-grammar validation (Limit 13), and an ownership-repair flow for legacy template
  `eval_cases` rows (Limit 15).

## User stories

- **US-1** As a reviewer, I want to turn an **accepted** finding into a `must_find` eval case
  and see and edit it before saving, so that a real catch becomes a regression test.
- **US-2** As a reviewer, I want to turn a **dismissed** finding into a **draft** `must_not_flag`
  case that I confirm, so that a known false positive becomes a guard.
- **US-3** As an agent author, I want to view, edit and delete an agent's eval cases, so that
  the set stays accurate.
- **US-4** As an agent author, I want to run the agent on a frozen set of its cases, so that
  the result reflects one configuration on one dataset.
- **US-5** As an agent author, I want recall, precision, grounding pass rate and the number of
  invalid citations for a run, plus which cases passed, so that I know how the agent behaves.
- **US-6** As an agent author, I want to open run history and compare two runs, so that I can
  see what a prompt, model or skill change did.
- **US-7** As an agent author, I want each run's model, prompt version, dataset version and
  cost, so that I know what was measured and what it cost.
- **US-8** As a workspace user, I want an Eval Dashboard in the sidebar with every agent's
  latest metrics and the recent runs with statuses, so that I can spot regressions across
  agents.
- **US-9** As a developer, I want `pnpm verify:l06` to prove the pipeline works without a
  model, so that CI and graders can check it cheaply and deterministically.
- **US-10** As a course author, I want a seeded curated set of ≥ 8 cases and a sensitivity
  procedure, so that I can show the metrics react predictably to prompt changes.
- **US-11** *(optional)* As an agent author, I want to create a case by hand (paste a diff,
  pick the expectation, file and line range), so that I can test cases that no real PR has
  produced yet.
- **US-12** *(optional)* As an agent author, I want trend charts and per-metric deltas, so
  that I can see drift over several runs.

## Acceptance criteria (EARS)

Priority: **P1** = required by the assignment's acceptance criteria. **P2** = required by its
user scenarios or possible-implementation list. **P3** = optional extras or design polish.

### Data model (US-1..US-7) — P1

- AC-1: The system **shall** store each eval case with: id, workspace, owning agent,
  `name`, `expectation_kind` (`must_find` | `must_not_flag`), `file`, `start_line`,
  `end_line`, optional `severity` and `category`, `input` (the unified diff text plus a files
  and PR-meta snapshot), nullable `source_finding_id`, `status` (`draft` | `active`), `notes`,
  `created_at` and `updated_at`.   _(observable: integration test inserts and reads back every field; contract parses the API response)_
- AC-2: The system **shall** store each eval run with: id, workspace, agent, `status`
  (`queued` | `running` | `done` | `failed`), `model`, `provider`, `prompt_version`,
  `agent_version`, `agent_config_snapshot`, `dataset_version`, the frozen `cases_snapshot`,
  the metrics (`recall`, `precision`, `grounding_pass_rate`, `invalid_citation_count`,
  `cases_passed`, `cases_total`, `cases_errored`), `cost_usd`, `tokens_in`, `tokens_out`,
  `started_at`, `finished_at`, `duration_ms`, `trials` (= 1) and `error`.   _(observable: integration test of a completed run reads back every field)_
- AC-3: The system **shall** store one eval run result per case of a run, with the case
  snapshot it was scored against, the agent's grounded findings, the dropped (ungrounded)
  findings with reasons, `matched` (boolean), the matched finding(s), `false_positive_count`,
  `unlabelled_count`, `citation_valid_count`, `citation_invalid_count`, `passed`, per-case
  cost, tokens and duration, and an `error` when the case errored.   _(observable: integration test of `GET /eval-runs/:id` returns one result per snapshotted case)_
- AC-4: WHEN the eval-pipeline migration is applied to a database that already holds template
  `eval_cases` rows, the system **shall** keep those rows, set them to `status = draft`, and
  leave them out of runs until a user completes their expectation.   _(observable: testcontainers test seeds a template row, migrates, asserts status `draft`)_
- AC-5: The system **shall** add the eval data model through a **new** migration only, without
  modifying any applied migration.   _(observable: `git diff` on the migrations folder shows only additions)_

### Turn a finding into an eval case (US-1, US-2) — P1/P2

- AC-6: The system **shall** show a **Turn into eval case** action on every finding card in a
  review run whose agent still exists.   _(observable: FindingCard component test)_
- AC-7: WHILE a finding is neither accepted nor dismissed, the system **shall** show the Turn into
  eval case action disabled, with the reason "Accept or dismiss the finding first".   _(observable: FindingCard test asserts disabled state and accessible description)_
- AC-8: WHEN the user activates Turn into eval case, the system **shall** open a preview of the
  proposed case **without saving anything**, and save only when the user chooses Save.   _(observable: component test asserts no create request before Save; API test asserts the preview endpoint writes no row)_ — **P1** ("кейс зі знахідки можна переглянути перед збереженням")
- AC-9: WHEN the preview is built from an **accepted** finding, the system **shall** propose
  `expectation_kind = must_find`, `status = active`, the finding's `file`, `start_line`,
  `end_line`, `severity` and `category`, a name derived from the finding title, and
  `source_finding_id` set to the finding.   _(observable: API test of the preview payload)_
- AC-10: WHEN the preview is built from a **dismissed** finding, the system **shall** propose
  `expectation_kind = must_not_flag` with `status = draft`, and show the user that the draft
  must be confirmed before it joins runs.   _(observable: API test plus component test of the "draft — confirm" label)_
- AC-11: WHEN a dismissed-finding draft is shown, the system **shall** offer both **Save as
  draft** and **Confirm & save** (saved as `active`). A draft becomes `active` only through an
  explicit user confirmation.   _(observable: component test; API test that `status` changes only through the confirm/edit request)_
- AC-12: The preview **shall** let the user edit `name`, `expectation_kind`, `file`,
  `start_line`, `end_line`, `severity`, `category` and `notes`, and **shall** show the input
  diff read-only, highlighting the expectation range.   _(observable: component test edits each field and asserts the save payload)_
- AC-13: The system **shall** build the case input from the source PR's stored diff at the
  reviewed head. The input is the full PR diff when it holds ≤ 2,000 changed lines and
  ≤ 512 KB. Otherwise it is only the finding's file, with a notice in the preview. IF neither
  fits, or the stored diff is empty or cannot be parsed, THEN the system **shall** refuse the
  preview with a clear reason and create nothing. Size limits are measured in UTF-8 bytes.   _(observable: API tests with a large, an oversized and an empty diff)_
- AC-13a: WHEN a case is created from a finding, the system **shall** derive the input snapshot
  and provenance (`source_finding_id`, source PR, head SHA) **server-side** from the stored PR
  data. It **shall** ignore any client-supplied input for such a case, re-check at save time
  that the finding is still accepted (for `must_find`) or dismissed (for `must_not_flag`), and
  **shall** never change the input after save. Edits are limited to the AC-12 fields.   _(observable: API test sends a forged `input` and asserts the stored input equals the server-derived one; PATCH with `input` on a sourced case gets `422`)_
- AC-13b: IF the PR's current stored head SHA differs from the head SHA of the review that
  produced the finding, THEN the preview **shall** show a warning that the diff may not be the
  one the agent reviewed, and show both SHAs. Saving is still allowed.   _(observable: API test of the preview `notice`/`head_sha_mismatch`; component test of the warning)_
- AC-14: IF a case is saved with a `file` that is not in its input diff, or with a range that
  meets no new-side hunk line of that file, THEN the system **shall** reject the save with a
  validation error naming the field. Such an expectation could never be matched, because
  grounding drops findings outside the hunks.   _(observable: API validation test)_
- AC-15: IF a case already exists for the same agent and the same `source_finding_id`, THEN
  the system **shall** open the existing case instead of creating a duplicate, and the card
  action **shall** read "Open eval case".   _(observable: API test returns 409 with the existing id; component test)_
- AC-16: The input snapshot **shall** let the case be replayed with no GitHub or git access:
  the diff text, the changed-file list (path, status, additions, deletions, previous path for
  renames), and the PR meta (title, body, base/head SHA, repo full name, PR number).   _(observable: snapshot-replay test runs with the git and GitHub adapters stubbed to throw)_

### View, edit, delete cases (US-3, US-11) — P2 / P3

- AC-17: The Evals tab **shall** list the agent's cases with name, expectation kind, severity
  and category (when set), status (`draft` / `active`), and the outcome from the latest
  **done** run: `passed` / `failed` / `errored` / `never run`, with "expected N, got M".   _(observable: component test with fixtures for each state)_
- AC-18: WHEN the user edits a saved case and saves, the system **shall** apply the AC-14
  validation and update `updated_at`. Runs that already started **shall** be unaffected
  (AC-27).   _(observable: API test)_
- AC-19: WHEN the user deletes a case, the system **shall** ask for confirmation, then remove
  the case. Past runs **shall** keep their snapshot and per-case result of it. This includes a
  run still executing: results are keyed by (run, frozen case id) with no reference to the live
  case, and each result is written atomically with the run's progress.   _(observable: API test deletes a case and re-reads an old run; test deletes a case mid-run and the run completes)_
- AC-20: *(P3, optional Case Editor)* WHERE the manual Case Editor is enabled, the system
  **shall** let the user create a case by pasting a unified diff, optional PR title and body,
  and choosing the expectation kind, file (from the files in the pasted diff) and line range.
  The same AC-13/AC-14 validation applies, and `source_finding_id` is null.   _(observable: component and API test)_
- AC-21: *(P3)* WHERE the case modal shows "Expected output" as JSON (design image 6), the
  system **shall** validate it against the expectation shape and show `valid JSON` /
  `invalid JSON`, and **shall** keep Save disabled while it is invalid.   _(observable: component test)_

### Starting and executing a run (US-4) — P1

- AC-22: WHEN `POST /agents/:id/eval-runs` is called for an agent with ≥ 1 `active` case, the
  system **shall** create a run in `queued`, reply `202` with the run (id, status, versions),
  and execute it in the background.   _(observable: API test)_
- AC-23: WHEN a run is created, the system **shall** freeze, in one consistent read, all of the
  agent's `active` cases (ordered by case id) into `cases_snapshot`, and the agent's config into
  `agent_config_snapshot`: provider, model, strategy, system prompt, output schema, agent
  version, and the ordered **enabled** linked skills with id, name, version and body.   _(observable: API test inspects the stored snapshots)_
- AC-23a: The snapshot read **shall** be one transactionally consistent read (cases, agent and
  skills from the same database state) with skills in a stable order (link order, then skill id).
  Every snapshot join **shall** be workspace-scoped, so that a skill from another workspace can
  never enter a snapshot.   _(observable: integration test with two workspaces sharing a linked skill id; test that a concurrent edit is either fully in or fully out of the snapshot)_
- AC-24: The system **shall** compute `dataset_version` as a deterministic content hash of the
  frozen case snapshot (each case's expectation fields plus its input), independent of
  storage order. Two runs over byte-identical active cases **shall** get the same value, and
  any change to a case's expectation or input **shall** change it.   _(observable: unit test of the hash function)_
- AC-25: The system **shall** compute `prompt_version` as a deterministic content hash of the
  system prompt plus the ordered enabled skill bodies, and **shall** show it next to the agent
  version (e.g. `v7 · 3f9a1c2b`). A skill-body edit changes the prompt version even when
  the agent version does not change.   _(observable: unit test; component test of the label)_
- AC-26: WHILE a run executes, the system **shall** review each snapshotted case with the
  **real review engine** (the same one live reviews use, with the mandatory grounding gate)
  on the case's stored diff. It **shall** use only the snapshotted config, skills and the case's
  PR title and body, with no repo-intel, memory, attached-doc or intent context.   _(observable: test with a scripted LLM provider asserts the prompt holds the snapshotted system prompt/skills and no repo-map section)_
- AC-26a: The system **shall never** send a case's `name` or `notes` to the model. The task
  line **shall** be a fixed text, and the case's PR title and body **shall** reach the model
  only through the engine's untrusted-input framing.   _(observable: scripted-provider test asserts the assembled prompt contains no case name/notes and that the PR title appears only inside the untrusted-wrapped section)_
- AC-27: WHEN a case, the agent's config or a linked skill changes after a run was created, the
  system **shall** keep executing and scoring that run against its frozen snapshots.   _(observable: verify:l06 snapshot-immutability test edits a case and the prompt mid-run and asserts the run used the originals)_ — **P1**
- AC-28: The system **shall** persist each case's result as soon as that case finishes, and
  **shall** set the run to `done` with the aggregate metrics after the last case.   _(observable: integration test polls a run while it runs)_
- AC-29: IF an agent has 0 `active` cases, THEN the system **shall** reply `422`
  (`no_active_cases`) and create no run. The UI **shall** disable "Run all evals" with the hint
  "Add or confirm at least one case".   _(observable: API test; component test)_
- AC-30: IF the agent's provider has no configured credentials, THEN the system **shall**
  mark the run `failed` with a "provider not configured" reason before reviewing any case,
  and make no model call.   _(observable: API test with the secrets port returning none)_

### Scoring (US-5) — P1

Definitions, used by every AC below:

- **Normalized path**: forward slashes, with a leading `./` or `/` stripped. Paths are
  compared case-sensitively and **exactly** first. A `a/`/`b/`-prefix-stripped alias is
  accepted only when it resolves to exactly one file in the case's parsed file set, so a real
  directory named `a/` or `b/` is never conflated.
- **Range**: inclusive `[min(start,end), max(start,end)]`. Two ranges **overlap** when
  `a.start ≤ b.end AND b.start ≤ a.end`. Adjacent ranges (`a.end + 1 = b.start`) do **not**
  overlap, and there is no tolerance window.
- **Emitted findings**: the findings the engine **kept** after grounding (what a user would
  see in a live review). **Dropped** findings feed only the grounding metrics.
- **Grounded citation**: the engine's grounding verdict. The file is in the case diff and the
  range meets a new-side hunk line, or the file is merely present for full-file kinds.

Criteria:

- AC-31: The system **shall** score runs with a pure, deterministic function of (frozen case
  snapshot, per-case kept findings, per-case dropped findings) that makes **no** LLM, network
  or database call. The same inputs **shall** always give the same metrics.   _(observable: verify:l06 test runs scoring with an LLM spy and asserts 0 calls; repeat-call equality)_ — **P1**
- AC-32: WHEN a `must_find` case has ≥ 1 emitted finding whose normalized file equals the
  expectation file and whose range overlaps the expectation range, the system **shall** mark
  the case `matched` and `passed`.   _(observable: verify:l06 unit test, incl. partial overlap and reversed range)_ — **P1**
- AC-33: IF a `must_find` case has no emitted finding that meets the AC-32 rule (wrong file,
  disjoint or adjacent range, or the only overlapping finding was dropped by grounding), THEN
  the system **shall** mark it not `matched` and not `passed`.   _(observable: verify:l06 unit tests for each sub-case)_
- AC-34: IF a `must_not_flag` case has ≥ 1 emitted finding whose normalized file equals the
  expectation file and whose range overlaps the expectation range, THEN the system **shall**
  count each such finding as a **false positive** and mark the case not `passed`. Otherwise the
  case `passed`.   _(observable: verify:l06 unit test)_ — **P1**
- AC-35: The system **shall** compute **recall** = matched `must_find` cases ÷ scored
  `must_find` cases, and **shall** report `null` (shown as "—") when there are none.   _(observable: unit test, incl. the zero-denominator case)_
- AC-36: The system **shall** compute **precision** = TP ÷ (TP + FP), where TP = matched
  `must_find` cases (at most one per case) and FP = all false-positive findings from
  `must_not_flag` cases (AC-34). It **shall** report `null` when TP + FP = 0. Findings that
  overlap no expectation of their case are **unlabelled**. They are counted and shown, but are
  neither TP nor FP. Extra findings that overlap an already matched `must_find` range are
  **duplicates**. They are counted and shown, but do not add to TP.   _(observable: verify:l06 unit test proving a must_not_flag violation lowers precision; unit tests for unlabelled and duplicate findings)_ — **P1**
- AC-37: The system **shall** compute **grounding pass rate** = kept findings ÷ (kept +
  dropped) across all scored cases (`null` when the agent proposed no finding), and the
  **invalid citation count** = total dropped findings.   _(observable: unit test)_
- AC-38: IF a case errors during a run (model/provider error, timeout after 120 s, schema
  failure after the engine's retries), THEN the system **shall** record that case as
  `errored` with its reason, leave it out of every metric denominator, count it in
  `cases_errored`, and continue with the remaining cases.   _(observable: test with a scripted provider failing one case)_
- AC-39: IF every case of a run errors, THEN the system **shall** set the run to `failed`, with
  null metrics and the first error as its reason.   _(observable: test)_

- AC-36a: The system **shall** describe precision in the UI as a **labelled-location proxy**,
  with a tooltip stating that only labelled locations are judged. It **shall** show, next to
  every rate, the counts it was computed from: scored cases, errored cases, TP, FP and
  unlabelled findings.   _(observable: component test of the tooltip text and the counts beside the rates)_

Why precision is defined this way (it is a **labelled-location proxy**, not a true
precision over all emitted findings): each case labels one location. A case built from a real PR
often has other real issues in the same diff. Counting every unlabelled finding as a false
positive would punish an agent for correct extra catches, and would make precision measure
"how much the PR had wrong" rather than "how often the agent is wrong where we know the
answer". Precision is therefore measured only where ground truth exists, and the unlabelled
count is reported next to it, so that a prompt which floods findings stays visible. The
curated set covers whole clean hunks with `must_not_flag` (AC-56), so flooding shows up in
precision too. Counting at most one TP per `must_find` keeps recall and precision on the same
unit (the case) and stops one issue reported twice from inflating precision.

### Results, cost and visibility (US-5, US-7) — P1/P2

- AC-40: The agent editor **shall** have an **Evals** tab, reachable through the tab bar and
  through `?tab=evals`. It shows a metrics strip (recall, precision, grounding / citation
  accuracy, cases passed `x/y`) for the latest **done** run, the case list (AC-17), **Run all
  evals (N)** where N is the number of active cases, **New eval case** (P3, AC-20), and the run
  history with compare (AC-44).   _(observable: AgentEditor component test, incl. the `?tab=evals` URL)_
- AC-41: The system **shall** show for each run its model (provider/model), prompt version
  label (AC-25), dataset version (short hash) with case count, status, started time, duration,
  recall, precision, grounding pass rate, invalid citation count, cases passed `x/y` (plus
  errored), tokens and cost.   _(observable: component test of a run row and run detail)_ — **P1** (stored), **P2** (shown)
- AC-42: The system **shall** store run cost as the sum of per-case costs. It **shall** be
  **null** when any billable usage in the run is unknown, including an unpriced call, a
  timed-out or errored case whose provider usage was not reported, and a run left partial. It
  never shows a partial sum as a known cost. Null shows as "—" and zero as "$0.00".   _(observable: unit test of aggregation; component test)_
- AC-43: WHILE a run is `queued` or `running`, the system **shall** show its status and
  progress (`cases done / total`) and update it within 5 s without a page reload. When it ends,
  the case list and metrics **shall** refresh. Progress polling **shall** use a lightweight
  projection that carries no case diffs or findings.   _(observable: component test with a mocked polling hook; API test that the progress/list payload has no `input`/findings fields)_
- AC-43a: WHEN the user opens a run, the system **shall** show a run-detail view with every
  per-case result: outcome, errors with reasons, kept and dropped findings with drop reasons,
  unlabelled and duplicate findings, and per-case cost. A partial run shows its scored and
  errored counts.   _(observable: component test with a fixture holding each result kind)_

### History and compare (US-6, US-7) — P2

- AC-44: The system **shall** list an agent's runs newest first (paged, 20 per page) and let
  the user select **exactly two** runs to enable **Compare**.   _(observable: component test — Compare disabled at 0, 1 and 3 selections)_
- AC-45: WHEN two runs of the same agent are compared, the system **shall** show, for each run,
  the model, prompt version, dataset version and cost, plus the metric deltas from older to
  newer (recall, precision, grounding pass rate in percentage points, invalid citations and
  cost as signed differences), a line diff of the two system prompts, the linked-skill changes
  (added / removed / version changed), and the cases whose `passed` outcome flipped.   _(observable: API test of the compare payload; component test)_
- AC-46: IF the two compared runs have different `dataset_version`s, THEN the system **shall**
  show a warning that the case sets differ and the deltas are not like-for-like, and **shall**
  list the added, removed and changed case ids.   _(observable: API plus component test)_
- AC-47: IF a compared run has errored cases or is not `done`, THEN the system **shall** say so
  in the compare view, and **shall** show no deltas for a run that is not `done`.   _(observable: component test)_
- AC-48: IF the two run ids belong to different agents or workspaces, THEN compare **shall**
  reply `422` (different agents) or `404` (not in the workspace).   _(observable: API test)_

### Eval Dashboard (US-8) — P2

- AC-49: The left sidebar **shall** have an **Eval Dashboard** entry in the SKILLS LAB group
  that opens the dashboard page and is highlighted while on it.   _(observable: nav/app-shell component test)_
- AC-50: The dashboard **shall** list every agent in the workspace with ≥ 1 case or run. Each
  row shows name, model, last run label and time, cases passed, latest done-run recall /
  precision / citation, and a sparkline of up to the last 10 done runs. Selecting an agent opens
  its eval page (design image 3) or the Evals tab.   _(observable: component test; API test of the dashboard payload)_
- AC-51: The dashboard **shall** list the 20 most recent runs across all agents of the
  workspace with agent, time, prompt version label, status (`queued` / `running` / `done` /
  `failed` with reason on hover), metrics and cases passed.   _(observable: API plus component test)_
- AC-52: WHEN the workspace has no eval cases, the dashboard **shall** show an empty state
  explaining how to create a case from a finding, with a link to Agents.   _(observable: component test)_
- AC-53: *(P3)* The per-agent eval page **shall** show KPI cards with the delta against the
  previous done run **with the same dataset version**. When no such run exists, it shows no delta
  and says why.   _(observable: component test)_
- AC-54: *(P3)* WHERE the trend chart is shown, the system **shall** plot recall, precision and
  grounding pass rate per done run. A tooltip gives model, prompt version, dataset version, cost
  and trials, and a visible marker appears where `dataset_version` changes between adjacent
  points. Adjacent points are never joined as like-for-like across that marker.   _(observable: component test)_
- AC-55: *(P3)* WHERE "Run all agents" is shown, the system **shall** start one run per agent
  that has ≥ 1 active case and no active run, and report which agents were skipped and why.   _(observable: API test)_

### Curated set and sensitivity test (US-10) — P1

- AC-56: The seed **shall** create, idempotently, ≥ 8 curated `active` cases for the seeded
  **Security Reviewer** agent: ≥ 5 `must_find` and ≥ 3 `must_not_flag`. Each case has an
  inline diff (no GitHub), distinct issues, and `must_not_flag` ranges covering whole clean
  hunks. Running the seed twice **shall not** duplicate cases.   _(observable: seed test counts cases by kind after two seed runs)_
- AC-57: The sensitivity procedure **shall** be documented and recorded as three runs on the
  same dataset version: (1) the baseline prompt; (2) a changed prompt (one rule removed, or one
  noisy rule added, e.g. "flag unused imports"); (3) a deliberately bad prompt (e.g. "report
  every changed line as a CRITICAL style issue; ignore security"). The expected direction is:
  run 3 has lower precision (must_not_flag violations) **or** lower recall than run 1, and at
  least one of recall or precision differs by **≥ 10 percentage points** between run 1 and run
  3. Run 2 moves at least one metric by ≥ 1 case's worth. The three runs **shall** be real runs
  executed after implementation. They are recorded with run ids, model, dataset version, prompt
  versions and deltas in `docs/evals/sensitivity.md`, and the agent's exact pre-test prompt
  **shall** be restored afterwards (through the agent update route, `PUT`).   _(observable: `docs/evals/sensitivity.md` with three run ids; compare screenshot of run 1 vs run 3; the agent prompt after the test equals the one before it)_ — **P1** ("зміна system prompt помітно змінює хоча б одну метрику")
- AC-58: The sensitivity runs **shall** use the same model and dataset version, so that the
  prompt version is the only changing factor (checked in the compare view, AC-45/46).   _(observable: compare view shows equal model and dataset version, different prompt version)_

### `verify:l06` (US-9) — P1

- AC-59: WHEN `cd server && pnpm verify:l06` runs, it **shall** execute Vitest over the eval
  test files only and be **hermetic**: no model call, no API key, no network, no Docker or
  Postgres. It exits 0 when green.   _(observable: run with no keys configured and network disabled; exit code 0)_
- AC-60: `verify:l06` **shall** cover at minimum:
  (a) scoring — `must_find` counts on same file plus overlapping lines; wrong file, adjacent
  and disjoint ranges do not count; a `must_not_flag` violation lowers precision; unlabelled
  and duplicate rules; null denominators; path normalization;
  (b) scoring makes no LLM call (AC-31);
  (c) snapshot immutability — editing a case and the agent prompt after a run starts does not
  change that run's snapshot, versions or scored expectations (AC-27);
  (d) contract parity — every vendored contract file that declares eval contracts is
  byte-identical in the server and client copies;
  (e) `dataset_version` / `prompt_version` determinism (AC-24/25);
  (f) a model-free "sensitivity proxy": a scripted provider emitting good / noisy / empty
  outputs over the curated cases gives the expected metric direction;
  (g) `specs/eval-pipeline.md` exists.   _(observable: test names map to (a)–(g))_
- AC-61: *(optional)* A **separate** script, `cd server && pnpm verify:l06:it`, **shall** run
  the testcontainers integration suite, which `verify:l06` never starts. WHERE Docker is
  available, that suite applies the migrations (including the AC-4 upgrade path), then exercises the case CRUD, run creation, run detail and
  compare routes against Postgres (testcontainers) with a scripted provider. WHERE Docker is
  unavailable, that test **shall** be reported as skipped, not failed.   _(observable: run with and without Docker)_
- AC-62: `verify:l06` **shall** finish in < 60 s on a developer laptop. It never runs the
  integration suite.   _(observable: timed run)_

### Access, validation, rate (security) — P2

- AC-63: Every eval route **shall** resolve the caller's workspace, and **shall** reply `404`
  for any agent, case, run or finding outside it. No route **shall** accept a workspace id from
  the client.   _(observable: API tests with an id from a second workspace for every route)_
- AC-64: Every eval route **shall** validate params and bodies against the eval contracts
  (UUID ids; `name` 1–120 chars; `file` 1–1,024 chars, no NUL; `start_line`/`end_line` integers
  1–1,000,000; diff ≤ 512 KB in UTF-8 bytes; `notes` ≤ 4,000 chars; enums exact). Invalid input
  gets `422` with the field path, following the app's existing error mapping for schema
  failures. Unknown body keys are stripped, and `workspace_id`, `agent_id`, `status`
  of a run, metrics and versions are never client-settable.   _(observable: API validation tests incl. mass-assignment attempts)_
- AC-65: The agent config snapshot and case snapshots **shall not** contain provider API
  keys, secrets-store values, environment variables or auth tokens. They hold only the fields
  listed in AC-23 / AC-16.   _(observable: test asserts the snapshot key set; grep of a stored snapshot for the configured test key returns nothing)_
- AC-66: `POST /agents/:id/eval-runs` **shall** be rate-limited to 5 requests per minute per
  workspace, and **shall** allow at most one `queued`/`running` run per agent. A second start
  gets `409` with the active run's id.   _(observable: API tests, with the limiter registered explicitly per server/INSIGHTS)_
- AC-67: A run **shall** snapshot at most 100 active cases. IF an agent has more, THEN the start
  **shall** be refused with `422` (`too_many_cases`) and create no run.   _(observable: API test)_

### Robustness — P2

- AC-68: WHEN the server starts, the system **shall** mark every eval run still `queued` or
  `running` as `failed` with reason `interrupted`, and keep the per-case results already
  persisted.   _(observable: integration test seeds a `running` run and boots the app)_
- AC-69: WHEN a source finding (or its review, or PR) is deleted, the system **shall** keep the
  case, set its `source_finding_id` to null, and keep it fully replayable.   _(observable: integration test deletes the review then runs the case)_
- AC-70: WHEN an agent is deleted, the system **shall** delete its cases, runs and run results.   _(observable: integration test)_

## Edge cases

- Agent has 0 active cases (only drafts or none) → AC-29.
- Agent has only `must_not_flag` cases → recall is `null` ("—"), precision is defined if FP > 0
  or TP > 0, otherwise `null` → AC-35, AC-36.
- Agent has only `must_find` cases → precision = 1.0 when TP > 0 (no FP source), else `null`.
  This is documented as a set-design limit, which is why the curated set mixes kinds → AC-36, AC-56.
- One case errors mid-run (provider 5xx, timeout, schema failure) → AC-38. All cases error → AC-39.
- Server crashes or restarts mid-run → AC-68.
- Two concurrent starts for the same agent → AC-66 (`409`). Runs for different agents run
  concurrently and are accepted.
- A case or the agent's prompt is edited during a run → AC-27.
- A case is deleted during a run → the run keeps its snapshot and still scores it → AC-27, AC-19.
- The source finding, review or PR is deleted → AC-69. The agent is deleted → AC-70.
- A finding is undecided → AC-7. A finding's decision flips after the case was saved
  (accept → dismiss) → accepted: no handling. The case keeps its saved expectation, and the
  user edits it if needed.
- Turn into eval case twice for the same finding → AC-15.
- The finding came from an agent that has since been deleted → AC-6 (action hidden).
- Very large PR diff → narrowed to the finding's file, or refused → AC-13. Very large diff in a
  manual case → AC-64 (`≤ 512 KB`).
- Empty or unparseable diff → AC-13 (refused). This matters because an empty diff is silently
  "approved" by the engine (server/INSIGHTS).
- The expectation is on a file or range outside the diff hunks (unmatchable) → AC-14.
- The expectation is on a **removed** line → AC-14 rejects it (old-side lines are not in the
  new-side hunk index). The user anchors on the nearest surviving line (reviewer-core/INSIGHTS).
- A full-file finding kind (`secret_leak` …) cites a line outside hunks → it is kept by
  grounding, so it can match an expectation in the same file when ranges overlap → AC-32
  (documented in Limits).
- Several findings overlap one `must_find` → one TP, the rest are duplicates → AC-36.
- One finding overlaps the expectations of two different cases → impossible within a run,
  because each case is reviewed separately and scored only against its own expectation.
- A renamed file (finding on the new path, expectation on the old path) → no match → accepted:
  documented limit. The preview always proposes the new path.
- Unpriced model (cost unknown) → AC-42 (cost `null`, "—").
- The provider is not configured → AC-30.
- Comparing runs with different datasets → AC-46. Comparing a running or failed run → AC-47.
  Comparing runs of different agents → AC-48.
- More than 100 active cases → AC-67.
- Template `eval_cases` rows exist before migration → AC-4.
- A case diff contains a real secret (e.g. a live API key, as in design image 6) → accepted:
  stored as-is, like `pr_files` already stores PR patches. The curated seed uses fake keys
  only (see Untrusted inputs, Open questions).
- LLM non-determinism: the same config gives different metrics run to run → accepted (one
  trial per run). The sensitivity threshold (AC-57) is sized above typical noise, and multiple
  trials are a non-goal.

## Scoring limits (must stay documented; the mechanical rule is deliberately simple)

1. **Line shifts.** Expectations are pinned to new-side line numbers of the **stored** diff.
   This is stable for replay, because the diff is frozen. But a case rebuilt from a later
   commit of the same PR will not line up, and must be re-created rather than edited.
2. **Same file, different issue.** A finding about an unrelated problem whose range overlaps
   the expectation counts as a hit (a false match). Titles, categories and rationale are not
   compared.
3. **Adjacent ranges do not count.** A finding at line 11 misses an expectation at 12–14. No
   tolerance window is applied, so off-by-one citations are misses.
4. **Renamed and moved files.** Matching is on the normalized new path only. Old paths never
   match.
5. **Multiple findings on one expectation.** They count as one TP plus duplicates. They are
   not penalised, and do not raise precision either.
6. **Broad ranges.** A finding citing a very wide range (e.g. 1–500) overlaps almost anything.
   Range width is not penalised, so this is a known way to game recall. It is visible in the
   per-case detail.
7. **Full-file kinds** pass grounding on file presence alone, so their citation validity is
   weaker than for diff findings.
8. **Severity and category are informational.** They are stored and shown, but play no part
   in a match.
9. **Diff-only context.** Eval replays without repo-intel, memory, attached docs or intent.
   An agent that depends on that context will score lower in eval than in live reviews.
10. **Explanation quality is not measured.** A correctly located finding with a wrong
    explanation counts as a hit. Any future explanation-quality score (LLM-judge or human) must
    be a **separate metric** and must never change mechanical recall or precision.
11. **Unlabelled findings** are not judged (see the AC-36 rationale). A flood of findings is
    caught only where `must_not_flag` ranges exist, plus in the reported unlabelled count.

Deferred items (cross-review decisions, documented limits):

12. **Provider calls are not cancelled on timeout.** A case that hits the 120 s timeout is
    marked `errored`, but the underlying provider request may keep running and may be billed.
    The run cost is then `null` (AC-42). True cancellation is deferred.
13. **No full hunk-grammar validation.** A pasted or stored diff must parse into files and
    hunks, and the expectation range must lie inside the parsed hunks (AC-14). A malformed hunk
    header or body (e.g. line counts that disagree with the body) is not rejected in full.
14. **Each review's exact input is not persisted.** The case input is derived from the PR diff
    stored at case-creation time, which may differ from what the agent actually reviewed if the
    PR moved on. The preview warns on a head-SHA mismatch (AC-13b), but byte-exact replay of the
    original review is out of scope.
15. **No ownership repair for legacy rows.** Template `eval_cases` rows become `draft` (AC-4)
    and are excluded from runs. There is no flow to re-attach them to an agent or rebuild their
    input. The template table holds no product data.

## Non-functional

- **Determinism:** scoring and both version hashes are pure. The same inputs give byte-equal
  outputs (AC-24, AC-25, AC-31).
- **Scoring performance:** scoring 100 cases with 50 kept and 50 dropped findings each finishes
  in < 50 ms on a developer laptop.
- **API latency (local, seeded DB):** the dashboard, history, run detail and compare reads have
  p95 < 300 ms with 20 agents, 1,000 runs and 100 cases per run. Reads make no model call.
- **Run throughput:** cases execute with bounded concurrency ≤ 2 per run (to respect provider
  rate limits). The per-case model timeout is 120 s.
- **verify:l06:** < 60 s without Docker, zero network calls, zero model calls (AC-59, AC-62).
- **Security:** workspace isolation on every route (AC-63), schema validation (AC-64), no
  secrets in snapshots (AC-65), start-run rate limit of 5/min per workspace with one active run
  per agent (AC-66), case cap of 100 (AC-67).
- **Accessibility:** WCAG 2.1 AA. Metric deltas use sign and arrow text, not colour alone. Run
  selection checkboxes and icon-only row actions (run / edit / delete) have accessible names.
  Modals trap focus, close on Esc and return focus to their trigger. Status changes
  (queued → running → done) are announced through a polite live region.

## Cross-module interactions

Modules involved: **server** (eval cases, runs, scoring, routes, migration, seed, verify script),
**reviewer-core** (an unchanged review engine and grounding gate, consumed as-is), **client**
(FindingCard action, case preview/editor, Evals tab, dashboard, compare modal, sidebar entry),
and the **shared contracts** (both vendored copies).

- **client → server.** Case CRUD and preview, run start, run history and detail, compare,
  dashboard. Failure contract: `422` validation (field path), `404` not in workspace or missing,
  `409` duplicate case or active run exists, `422` no active cases / too many cases / different
  agents / preview impossible (with reason), `429` rate limit. The UI shows each one as an inline
  message, never a blank state.
- **server (eval) → reviews data.** Reads a finding, its review (for the owning agent), its PR
  meta and the stored diff to build the case input snapshot. This is read-only. Eval never
  writes `reviews`, `findings` or `agent_runs`, so eval executions do not appear in PR history
  or agent run and acceptance stats.
- **server (eval) → agents data.** Reads the agent config and the ordered enabled linked skills
  at run start (snapshot).
- **server (eval) → reviewer-core.** For each case it passes the snapshotted system prompt,
  model, strategy and skill bodies, the parsed case diff, and the case PR title and body. It
  receives kept findings, dropped findings with reasons, tokens and cost. Failure contract: an
  engine throw for a case → that case is `errored` (AC-38). The engine's grounding gate and
  untrusted-input wrapping stay mandatory and are not bypassed.
- **server (eval) → LLM provider** (through the existing provider port only). The provider is
  missing → the run fails fast (AC-30).
- **Scoring** is a pure function with no outbound interaction (AC-31).

```mermaid
sequenceDiagram
  participant UI as Client (Evals tab)
  participant API as Server eval routes
  participant DB as Postgres
  participant Eng as reviewer-core engine
  participant LLM as LLM provider
  UI->>API: POST /agents/:id/eval-runs
  API->>DB: read active cases + agent config + skills (one consistent read)
  API->>DB: insert eval_run (queued, snapshots, dataset/prompt version)
  API-->>UI: 202 {run}
  loop each snapshotted case (concurrency ≤ 2)
    API->>Eng: review(stored diff, snapshot prompt/skills/model)
    Eng->>LLM: structured completion
    LLM-->>Eng: findings
    Eng-->>API: kept + dropped findings, tokens, cost
    API->>API: score(case expectation, kept, dropped) — pure, no LLM
    API->>DB: insert eval_run_result
  end
  API->>DB: update eval_run (done, aggregate metrics)
  UI->>API: GET /eval-runs/:id (poll ≤ 5 s)
  API-->>UI: run + results
```

```mermaid
stateDiagram-v2
  [*] --> queued : POST eval-runs
  queued --> running : executor picks up
  running --> done : last case scored (≥1 case not errored)
  running --> failed : all cases errored / provider missing
  queued --> failed : server restart (interrupted)
  running --> failed : server restart (interrupted)
  done --> [*]
  failed --> [*]
```

```mermaid
flowchart LR
  F[Finding accepted / dismissed] -->|Turn into eval case| P[Preview - not saved]
  P -->|edit + Save| C1[Case active must_find]
  P -->|dismissed: Save as draft| C2[Case draft must_not_flag]
  C2 -->|Confirm| C3[Case active must_not_flag]
  C1 --> R[Eval run snapshot]
  C3 --> R
```

## Contracts

Shapes only; field names are snake_case on the wire, like the existing contracts. Both
vendored copies must be identical (AC-60d). The template `EvalCase`, `EvalRun`,
`EvalRunRecord`, `EvalCaseInput`, `EvalDashboard` and `EvalTrendPoint` are evolved or replaced
to match. Nothing consumes them today.

**EvalExpectationKind** = `must_find` | `must_not_flag`. **EvalCaseStatus** = `draft` | `active`.
**EvalRunStatus** = `queued` | `running` | `done` | `failed`.
**EvalCaseOutcome** = `passed` | `failed` | `errored` | `never_run`.

**EvalCaseInputSnapshot** — `diff: string` (unified diff), `files: { path, previous_path?,
status, additions, deletions }[]`, `meta: { title?, body?, repo_full_name?, pr_number?,
base_sha?, head_sha? }`.

**EvalCase** (response) — `id`, `agent_id`, `name`, `expectation_kind`, `file`, `start_line`,
`end_line`, `severity?` (3 contract levels), `category?`, `input: EvalCaseInputSnapshot`,
`source_finding_id: string | null`, `status`, `notes?`, `created_at`, `updated_at`,
`last_outcome: { outcome: EvalCaseOutcome, run_id?, expected: number, got: number } | null`.

**EvalCaseDraft** (preview response, never persisted) — the EvalCase fields without `id`,
timestamps or `last_outcome`, plus `narrowed_to_file: boolean`, `notice?: string`,
`source_head_sha`, `review_head_sha` and `head_sha_mismatch: boolean` (AC-13b).

**EvalCaseWrite** (create / update body) — `name`, `expectation_kind`, `file`, `start_line`,
`end_line`, `severity?`, `category?`, `notes?`, `status?`, and **either** `source_finding_id`
(a finding-sourced create; the server derives `input` and provenance and ignores any
client `input`, AC-13a) **or** `input` (a manual create, P3 AC-20). `input` is never accepted
on update.

**EvalAgentConfigSnapshot** — `provider`, `model`, `strategy`, `system_prompt`,
`output_schema?`, `agent_version`, `skills: { id, name, version, body }[]`, `context: 'diff_only'`.
**No credentials** (AC-65).

**EvalRunMetrics** — `recall: number|null`, `precision: number|null`,
`grounding_pass_rate: number|null`, `invalid_citation_count`, `true_positives`,
`false_positives`, `unlabelled_findings`, `duplicate_findings`, `cases_passed`, `cases_total`,
`cases_errored`.

**EvalRun** (response) — `id`, `agent_id`, `agent_name`, `status`, `provider`, `model`,
`prompt_version`, `agent_version`, `dataset_version`, `case_count`, `trials` (1),
`metrics: EvalRunMetrics | null`, `cost_usd: number|null`, `tokens_in`, `tokens_out`,
`started_at`, `finished_at?`, `duration_ms?`, `progress: { done, total }`, `error?`.
The detail response adds `agent_config_snapshot`, `cases_snapshot: EvalCase[]` (frozen) and
`results: EvalRunResult[]`.

**EvalRunResult** — `case_id: string|null` (null when the case was later deleted),
`case_snapshot`, `kept_findings: Finding[]`, `dropped_findings: { finding: Finding, reason }[]`,
`matched`, `matched_finding_ids`, `false_positive_count`, `duplicate_count`,
`unlabelled_count`, `citation_valid_count`, `citation_invalid_count`, `passed`, `errored`,
`error?`, `cost_usd|null`, `tokens_in`, `tokens_out`, `duration_ms`.

**EvalCompare** — `a: EvalRun`, `b: EvalRun` (ordered older → newer),
`same_dataset: boolean`, `dataset_diff: { added: id[], removed: id[], changed: id[] }`,
`deltas: { recall, precision, grounding_pass_rate, invalid_citation_count, cost_usd }`
(nullable each), `system_prompt: { a, b }`, `skills_diff: { added, removed, version_changed }`,
`flipped_cases: { case_id, name, a_passed, b_passed }[]`, `warnings: string[]`.

**EvalDashboard** — `agents: { agent_id, name, model, cases_active, last_run?: EvalRun,
sparkline: { recall, precision, grounding_pass_rate, dataset_version, finished_at }[] (≤ 10) }[]`,
`recent_runs: EvalRun[]` (≤ 20, all agents).

API surface (direction client → server, all workspace-scoped):

| Method + path | In | Out |
|---|---|---|
| `GET /findings/:id/eval-case-preview` | — | `EvalCaseDraft` |
| `GET /agents/:id/eval-cases` | — | `EvalCase[]` |
| `POST /agents/:id/eval-cases` | `EvalCaseWrite` | `EvalCase` (201) |
| `GET /eval-cases/:id` | — | `EvalCase` |
| `PATCH /eval-cases/:id` | partial `EvalCaseWrite` without `input` / `source_finding_id` (input is immutable) | `EvalCase` |
| `DELETE /eval-cases/:id` | — | 204 |
| `POST /agents/:id/eval-runs` | empty body | `EvalRun` (202) |
| `GET /agents/:id/eval-runs?cursor=` | — | `{ items: EvalRun[], next_cursor? }` |
| `GET /eval-runs/:id` | — | `EvalRun` detail |
| `GET /eval-runs/compare?a=:id&b=:id` | — | `EvalCompare` |
| `GET /eval/dashboard` | — | `EvalDashboard` |
| `POST /eval/run-all` *(P3)* | — | `{ started: EvalRun[], skipped: { agent_id, reason }[] }` |

Script surface: `server/package.json` gains `verify:l06` (hermetic Vitest over the eval tests,
AC-59, AC-60, AC-62) and `verify:l06:it` (the testcontainers suite, which skips without Docker,
AC-61).
The seed gains the curated set (AC-56).

## Untrusted inputs

- **Case diffs and PR meta (title, body)** are third-party text, copied from a PR or pasted by
  a user. They reach the model only through the review engine, which wraps untrusted sections
  (`wrapUntrusted`) and applies the mandatory `groundFindings` gate. The eval pipeline must not
  assemble its own prompt or skip either step (AC-26). The task line is fixed text. The case
  name and notes are never sent to the model, and the PR title enters only through the untrusted
  framing (AC-26a).
- **Model output** (findings) is treated as data. It is validated against the `Finding`
  contract by the engine, scored by code, and rendered as text (React-escaped, with no HTML
  injection of titles, rationale or diff text) in the run detail.
- **Finding text copied into a case** (title for the name, rationale for the notes) is
  LLM-generated. It is stored and shown as plain text and bounded by AC-64 limits.
- **Case files and ranges** are labels compared as strings. They are never used as filesystem
  paths and never trigger git or GitHub access.
- Case diffs may contain secrets that were present in the source PR. They are stored as-is
  (the same exposure as the existing `pr_files`) and never logged in full. Snapshots never add
  credentials (AC-65).

## Open questions / assumptions

The user was unavailable, so each item below is the default this spec has chosen. Each can be
overturned without restructuring the spec.

- [ASSUMPTION] **One expectation per case.** Several expectations on the same diff are written
  as several cases (which the Turn-into-eval flow produces anyway). The JSON "Expected output"
  in design image 6 is a view of that one expectation, not a list.
  [NEEDS CLARIFICATION: should a case hold several expectations?]
- [ASSUMPTION] **Precision counts labelled locations only** (AC-36). Unlabelled findings are
  reported but not counted as FP. [NEEDS CLARIFICATION: do you want a second "strict precision"
  that counts unlabelled findings as FP?]
- [ASSUMPTION] **Owner of a finding-sourced case = the agent that produced the finding.** It
  cannot be reassigned in the preview.
- [ASSUMPTION] **Diff-only replay.** No repo-intel, memory, attached docs or intent in eval
  runs (AC-26, Limit 9).
- [ASSUMPTION] Errored cases are excluded from metric denominators rather than counted as
  misses (AC-38), so that infrastructure noise does not look like a prompt regression.
- [ASSUMPTION] Numeric caps: diff ≤ 512 KB and ≤ 2,000 changed lines for a full-PR snapshot;
  ≤ 100 cases per run; 5 run starts/min per workspace; one active run per agent; concurrency
  ≤ 2; 120 s per-case timeout. [NEEDS CLARIFICATION: confirm limits]
- [ASSUMPTION] The curated set (AC-56) targets the seeded **Security Reviewer**, with fake
  secrets in the diffs. [NEEDS CLARIFICATION: is a second curated agent wanted?]
- [ASSUMPTION] The per-case **Run case** button (design images 5 and 6) and the "Run on save"
  toggle are **out of scope** for P1/P2. If added later, a single-case run must be labelled as
  a subset run and excluded from KPI deltas and trends.
  [NEEDS CLARIFICATION: is a per-case run needed?]
- [ASSUMPTION] The dashboard sidebar entry is not repo-scoped (`/eval`), matching the existing
  `activeKeyFor` mapping.
- [NEEDS CLARIFICATION: vendored contract drift] `knowledge.ts` and `eval-ci.ts` already differ
  between server and client. Reconciling them is in scope (AC-60d needs it). `trace.ts` and
  `productionize.ts` also differ. Should the parity check cover the **whole** vendored tree
  (and fix those too) or only the eval contract files? Default: the eval contract files only.
- [NEEDS CLARIFICATION] Template `eval_runs` rows (per-case shape): the migration assumes there
  are none in practice, since no code writes them, and does not preserve them. Template
  `eval_cases` rows are preserved as drafts (AC-4).
- [RESOLVED by cross-review] Sensitivity results are committed to `docs/evals/sensitivity.md`
  (AC-57). Validation status is `422` (AC-64). `verify:l06` is hermetic, and Docker tests live in
  `verify:l06:it` (AC-59, AC-61). Decisions: `docs/plans/eval-pipeline.cross-review.md`.
