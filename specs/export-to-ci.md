# Spec: Export to CI (L07 Feature B)   |   Spec ID: SPEC-2026-12-15-export-to-ci   |   Status: draft
Supersedes: none (implements LAB.md "Feature B"; consumes the existing `agent-runner` package as-is plus small additive changes)

## Problem & why

Today a DevDigest agent only runs inside the local studio: someone has to open the studio,
import the PR and click "Run review". Teams want the same agent, with the same prompt,
skills and gate policy, to run automatically on every pull request in the target repository's
own CI. It should be able to fail the check (and so block the merge) when it finds
something serious, and the results should come back into the studio for observability.

The CI-side half already exists in this fork: the `agent-runner` package (an ncc-bundled
CLI that runs the real `reviewer-core` pipeline in GitHub Actions). The studio-side half does
not exist yet. Nothing exports an agent, generates a workflow, opens the installation PR,
or brings results back. This feature builds that half, keeping it as simple as possible
("we iterate later once we know what users need").

## Context — what already exists vs. what must be built

Verified by reading the worktree `feat/export-to-ci` on 2026-12-15.

| Area | Exists today | Must be built |
|---|---|---|
| Server `ci/` module | **Does NOT exist.** `server/src/modules/` has no `ci/`; `server/src/modules/index.ts` registers no CI routes. Comments in `agent-runner/src/manifest.ts` / `context.ts` refer to `server/src/modules/ci/manifest.ts` / `workflow.ts`, but those files are absent. The course claim "a ready `ci/` module with manifest serialization, workflow generation and ingest" does **not** hold for this fork. | The whole server side: manifest + skill serialization, workflow generation, export (commit + PR / zip), installations, pull-based ingest, CI-runs listing. |
| Shared contracts | `server/src/vendor/shared/contracts/eval-ci.ts` (identical in `client/src/vendor/shared/contracts/eval-ci.ts`) already defines `CiTarget`, `CiFile`, `AgentManifest`, `CiExportInput`, `CiInstallation`, `CiExport`, `CiRunStatus`, `CiRun`, `CiResultArtifact`. `CiFailOn` = `never \| critical \| warning \| any` lives in `contracts/knowledge.ts`. Not referenced by any server module or client code yet. | Additive extensions only (see *Contracts*), in both vendored copies identically. |
| DB | `server/src/db/schema/ci.ts`: `ci_installations` (agent_id, repo, target_type, installed_at) and `ci_runs` (ci_installation_id, pr_number, ran_at, status, findings_count, cost_usd, github_url, source). `agent_runs.source` enum `local \| ci` (default `local`) and `agent_runs.blockers` in `server/src/db/schema/runs.ts`. `agents.ci_fail_on` (migration 0003) and `agents.version` in `server/src/db/schema/agents.ts`. Latest migration: `0015_abnormal_quentin_quire.sql`. | One new generated migration that adds the columns the extended records need: installation snapshot, run identity and SHA, the agent-run link, severity counts, and an ingest uniqueness key. |
| GitHub adapter | `GitHubClient` port (`server/src/vendor/shared/adapters.ts:152`) + `OctokitGitHubClient` (`server/src/adapters/github/octokit.ts`) built with the user's `GITHUB_TOKEN` from `SecretsProvider` (`server/src/platform/container.ts:173`). Already has `commitFiles` (one atomic commit via Git Data API, create-or-fast-forward branch), `openPullRequest`, `findOpenPr`. No module calls them yet. | New port capabilities: repo access check (default branch + push permission), list a workflow's runs, download a run's artifact. Mock counterparts in `server/src/adapters/mocks.ts`. |
| Zip | `fflate` is already a server dependency (used by Skills import). | Reuse it for the zip download and for unzipping the GitHub artifact. |
| Runner | `agent-runner/` (`src/run.ts`, `manifest.ts`, `artifact.ts`, `context.ts`, `skills.ts`, `index.ts`). Loads exactly one `.devdigest/agents/*.yaml`, validates it with `AgentManifest`, reads `.devdigest/skills/<slug>.md` (slug regex `^[a-z0-9][a-z0-9_-]*$`), fetches the PR diff via the REST API and strips `.devdigest/**`, refuses fork PRs while the key is set, writes `devdigest-result.json` **before** posting, posts per `DEVDIGEST_POST_AS` (`github_review` default \| `pr_comment` \| `none`), and exits 1 iff the deterministic gate triggers or on a hard failure (no artifact then). `pnpm build` → `agent-runner/dist/index.js` (git-ignored by `agent-runner/.gitignore`). The artifact today has **no repo, no commit SHA, no model, and no gate result**. | Small additive change: the artifact also records repo, PR head SHA, model, agent version, gate result and blocker count, and the manifest gets an optional agent `version`. The runner logic is otherwise unchanged. |
| Client | Agent editor tabs: `TABS` in `client/src/app/agents/[id]/_components/AgentEditor/constants.ts` + `VALID_TABS` in `client/src/app/agents/[id]/page.tsx` (both must change together — client INSIGHTS 2026-06-18). Config tab already edits `ci_fail_on` (`ConfigTab.tsx:24`). Vendored `ExportWizardSteps` and `AutoTriggerStatus` in `client/src/vendor/ui/`. Sidebar items come from `client/src/vendor/ui/nav.ts` (`NAV`); `client/src/components/app-shell/helpers.ts:39` already maps `/ci-runs` → active key `ci-runs`, but there is no nav item and no page. | CI tab, the Export wizard modal, the `/ci-runs` page, one nav item, data hooks, `en` i18n strings. |
| Memory | A `memory` table exists (`server/src/db/schema/knowledge.ts:8`), but the runner never reads `.devdigest/memory.jsonl`. | Export reads it: Preview + PR include `.devdigest/memory.jsonl` (AC-62). Feature A's Learn action is the writer. |

**Runner bundle source (decision):** the server ships the **locally built** runner bundle,
`agent-runner/dist/index.js`, produced by `cd agent-runner && pnpm install && pnpm build`. It
is read from disk at preview/export time. The bundle stays git-ignored (no checked-in binary
artifact). If the file is missing, export fails with a message naming that build command
(AC-20). This is the simplest option that never ships a stale committed bundle.
`[NEEDS CLARIFICATION: build-on-demand vs. committing agent-runner/dist — default: build step, not committed]`

## Goals / Non-goals

- Goal: Export one agent from the studio to **GitHub Actions** in a repository the user picks. Two paths: (a) one atomic commit on branch `devdigest/ci` plus a PR, made through the GitHub API with the user's token, or (b) a zip download.
- Goal: Generate a least-privilege, SHA-pinned workflow that runs the bundled `agent-runner` from the **base** ref (`node .devdigest/runner/index.js`). The exit code is the check status.
- Goal: Pull CI results back into the studio (`agent_runs` with `source='ci'` + `ci_runs`) by reading workflow runs and their `devdigest-result.json` artifact via the GitHub API. Every result is verified (schema, repo, commit SHA) before it is stored.
- Goal: Show those results on a **CI Runs** page (N13) and on an agent **CI** tab: installations, workflow version, history, **Fail CI on**.
- Non-goal: CircleCI / Jenkins / Generic CLI generators. They appear in the wizard **disabled ("coming soon")**.
- Non-goal: Any public inbound endpoint, webhook receiver, GitHub App, or background poller. Ingest is pull-only: on page open, plus a manual Refresh.
- Non-goal: Ingesting individual findings into the `findings` table, or any finding attribution. CI runs carry counts only. Finding attribution belongs to Feature A.
- Non-goal: Editing the multi-run service, the PR feed or the PR page (Feature A's territory). CI runs are not shown in the PR feed.
- Non-goal: Several agents in one repository. This version allows one DevDigest agent per target repo (the runner reads exactly one manifest).
- Non-goal: making the runner consume `.devdigest/memory.jsonl` (it is exported as reviewable repo memory, AC-62, but agent-runner is unchanged).
- Non-goal: Configuring branch protection or required checks, or adding the `OPENROUTER_API_KEY` repo secret. These remain the user's manual steps; the wizard explains them.
- Non-goal: Uninstalling from a repo, deleting installations, or a date-range filter on CI Runs.
- Non-goal: e2e (agent-browser) flows for this feature.

## User stories

- US-1: As an agent author, I want to add my agent to a repository's CI from the agent page, so that it reviews every PR without me opening the studio.
- US-2: As an agent author, I want to preview (and tweak the workflow of) every file before anything is written, so that I know exactly what lands in the repo.
- US-3: As a repo maintainer, I want the export to arrive as a PR on a separate branch (or as a zip), so that nothing is written to the default branch without review.
- US-4: As a repo maintainer, I want the generated workflow to be least-privilege, pinned, fork-safe, and immune to PR-modified agent config, so that installing it does not open a supply-chain or secret-exfiltration hole.
- US-5: As an agent author, I want to choose when CI fails (never / critical / warning / any), so that the check can be a merge gate.
- US-6: As a team lead, I want a CI Runs page listing every CI review (repo, PR, agent, verdict, findings, cost, duration, job link), so that I can see what the agent did in CI.
- US-7: As an agent author, I want the agent's CI tab to show where it is installed, which version is deployed, and its CI history, so that I know when an installation is out of date.
- US-8: As a studio user, I want ingested results verified against the repo and commit, so that a forged or mismatched artifact never pollutes my data.

## Acceptance criteria (EARS)

### Wizard — entry and Target step (US-1, US-3)
- AC-1: WHEN the user clicks **Add to CI** (CI tab empty state, CI tab header, or "Add repository"), the system shall open the **Export to CI** modal. It shows the 4-step indicator *Target → Preview → Configure → Install*, with subtitle "Run <agent name> automatically on pull requests".   _(observable: component test — modal and step labels rendered, step 1 active)_
- AC-2: The Target step shall show four CI targets: **GitHub Actions** (preselected, "recommended", selectable), and **CircleCI**, **Jenkins** and **Generic CLI**, each visibly disabled with a "coming soon" label and not selectable by mouse or keyboard.   _(observable: component test — disabled targets have `aria-disabled` and clicking them leaves `gha` selected)_
- AC-3: The Target step shall require a **Repository** in `owner/name` form. It suggests the workspace's imported repos and also accepts any free-text value. **Continue** stays disabled until the value matches `^[A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100}$`.   _(observable: component test with valid and invalid values)_
- AC-4: WHEN the user continues from Target, the system shall check, with the user's GitHub token, that the repository exists and the token has push permission. IF it does not, THEN the system shall show an inline error on the Target step ("Your GitHub token can't write to owner/name") and not advance.   _(observable: route test with the GitHub mock returning 404 and push=false)_
- AC-5: IF no GitHub token is configured, THEN the Target step shall show an error that links to Settings › API Keys and not advance.   _(observable: route test — config error mapped to a typed error; component test shows the link)_
- AC-6: IF the chosen repository already has a studio installation of a **different** agent, THEN the system shall block the export with the message "owner/name already runs <other agent> in CI — one DevDigest agent per repository". IF it is the **same** agent, THEN the system shall treat the export as an update of that installation.   _(observable: service test)_

### Wizard — Preview and Configure (US-2, US-5)
- AC-7: The Preview step shall list, under "FILES TO CREATE", exactly these files: `.devdigest/agents/<agent-slug>.yaml`; one `.devdigest/skills/<skill-slug>.md` per **enabled** skill linked to the agent, in link order; `.devdigest/runner/index.js`; and `.github/workflows/devdigest-review.yml`. Selecting a file shows its contents, except for the runner, which shows its size and SHA-256 only.   _(observable: route test of the preview response + component test of the tree)_
- AC-8: The Preview step shall mark only the workflow file **editable**. The manifest, skills and runner are shown read-only.   _(observable: component test — only the workflow pane accepts input)_
- AC-9: The generated manifest shall parse as YAML and validate against `AgentManifest`, carrying the agent's current name, model, system prompt, skill slugs, strategy, `ci_fail_on`, and agent `version`, with `provider: openrouter`.   _(observable: unit test — serialize → YAML-parse → `AgentManifest.safeParse` succeeds and fields round-trip)_
- AC-10: The system shall derive every slug (agent and skill) as lowercase kebab-case that matches the runner's rule `^[a-z0-9][a-z0-9_-]*$`. Colliding skill slugs get numeric suffixes (`-2`, `-3`…), and each manifest `skills` entry names an exported skill file.   _(observable: unit test with names containing spaces, unicode, punctuation, and duplicates)_
- AC-11: IF the agent's provider is not `openrouter`, THEN the manifest model shall be written as `<provider>/<model>` (unchanged if it already contains `/`), and Preview shall show a notice that CI runs through OpenRouter with that model id.   _(observable: unit test + component test of the notice)_
- AC-12: The Configure step shall show the trigger chips `pull_request:opened` and `pull_request:synchronize` as always on (not toggleable), and `pull_request:reopened` as an optional toggle that defaults to off.   _(observable: component test)_
- AC-13: The Configure step shall offer **Post results as**: GitHub review (default, "recommended"), PR comment, or None (exit code only). The workflow passes the choice to the runner as `DEVDIGEST_POST_AS` = `github_review` \| `pr_comment` \| `none`.   _(observable: workflow golden test per option)_
- AC-14: The Configure step shall show the agent's current **Fail CI on** value and a hint: to block merges, set Fail CI on (CI tab) and add a required status check in the repo's branch protection; the OPENROUTER_API_KEY repository secret is required.   _(observable: component test)_
- AC-15: WHEN a Configure value changes after the user has hand-edited the workflow in Preview, the system shall regenerate the workflow from the new values and show an inline notice that manual edits were replaced.   _(observable: component test)_

### Wizard — Install (US-3)
- AC-16: WHEN the user chooses **Open a PR with these files** and clicks Install, the system shall write all exported files (with the edited workflow, if any) as **one** commit on branch `devdigest/ci`. The branch is created from the repo's default branch if it is missing. The system then opens a PR titled "Add DevDigest CI review" into the default branch, or reuses an already-open PR from `devdigest/ci`, and shows the PR URL as a link. It shall never write to the default branch.   _(observable: service test with the GitHub mock — one commit call with branch `devdigest/ci`, base = default branch; open-PR reuse path)_
- AC-17: WHEN the user chooses **Download as zip**, the system shall download a zip containing the same files at the same paths, with the same contents as the PR path would commit, and perform no GitHub write.   _(observable: route test — unzip the response and compare paths/bytes; GitHub mock records no write)_
- AC-18: WHEN an export succeeds (PR or zip), the system shall create or update the single installation record for (agent, repo). The record stores: target `gha`, exported agent version, exported `ci_fail_on`, workflow template version, runner bundle SHA-256, triggers, post mode, branch, PR URL (null for zip), and install time.   _(observable: service test — second export of the same agent+repo updates, never duplicates)_
- AC-19: IF any GitHub write in the PR path fails, THEN the system shall show GitHub's reason on the Install step with a Retry action. In that case the installation record is not created or changed, and the default branch is untouched.   _(observable: service test with the mock throwing on PR open)_
- AC-20: IF the runner bundle is not available to the server, THEN Preview and Install shall fail with the message "Runner bundle not built — run `cd agent-runner && pnpm install && pnpm build`", and nothing shall be written to GitHub.   _(observable: service test with the bundle path missing)_

### Generated workflow (US-4, US-5)
- AC-21: The generated workflow shall trigger **only** on `pull_request` with the selected types. It shall never use `pull_request_target`, `workflow_run`, `push`, or `issue_comment`.   _(observable: golden test parses the YAML `on:` keys)_
- AC-22: The generated workflow shall declare top-level `permissions` of exactly `contents: read` and `pull-requests: write`.   _(observable: golden test)_
- AC-23: The review job shall carry `if: github.event.pull_request.head.repo.full_name == github.repository`, so fork PRs never run it and never receive secrets.   _(observable: golden test)_
- AC-24: Every `uses:` in the generated workflow shall be pinned to a full 40-hex-character commit SHA (a trailing version comment is allowed). There shall be no tag or branch refs.   _(observable: golden test regex over every `uses:` line)_
- AC-25: The workflow shall check out `${{ github.event.pull_request.base.sha }}` with `persist-credentials: false` and shall never check out the PR head. The manifest, skills and runner bundle that execute are therefore always the base-ref copies; the PR head is reached only as the diff the runner fetches through the API.   _(observable: golden test asserts the checkout `ref` and that `head.sha`/`head_ref` appear in no checkout step)_
- AC-26: The workflow shall pass `OPENROUTER_API_KEY` only as `${{ secrets.OPENROUTER_API_KEY }}` in the runner step's `env`, and `GITHUB_TOKEN` only as `${{ github.token }}`. No `run:` script shall interpolate any `${{ github.event.* }}` expression. PR number, title, body, branch and comments reach the runner only via `env` (numeric PR number) or the event payload file.   _(observable: golden test — no `${{ github.event` expression appears inside any `run:` block; `secrets.OPENROUTER_API_KEY` is referenced exactly once and no other `secrets.*` is referenced)_
- AC-27: IF `.devdigest/runner/index.js` is absent at the base ref (for example on the installation PR itself, before merge), THEN the job shall print a notice "DevDigest is not installed on the base branch yet — skipping" and succeed without calling the model.   _(observable: golden test contains the guard; manual check on the install PR — check is green/neutral)_
- AC-28: IF the `OPENROUTER_API_KEY` secret is empty, THEN the job shall fail with a message naming the missing repository secret, before the runner starts.   _(observable: golden test contains the guard; manual check in a repo without the secret)_
- AC-29: The job result shall equal the runner's exit code (no `continue-on-error`): the check fails iff the deterministic gate against the exported `ci_fail_on` triggered or the runner hard-failed.   _(observable: golden test; manual E2E — Fail CI on: critical + a PR with a critical issue → red check)_
- AC-30: The workflow shall upload `devdigest-result.json` as an artifact named `devdigest-result`. The upload runs even when the review step failed (`if: always()`), does not error if the file is missing, and keeps the artifact for 30 days.   _(observable: golden test)_
- AC-31: The workflow shall cancel an in-progress run for the same PR when a newer one starts (one concurrency group per PR), and the job shall time out after 15 minutes.   _(observable: golden test)_
- AC-32: The workflow shall begin with a header comment naming the DevDigest workflow template version and the exported agent name and version. Generation shall be deterministic: the same inputs produce byte-identical output.   _(observable: golden snapshot test)_

### Runner artifact (US-8)
- AC-33: WHEN the runner writes `devdigest-result.json`, it shall also record the target `repo` (`owner/name`), the PR `head_sha` (taken from the event payload's `pull_request.head.sha`), `model`, the manifest's agent `version` (when present), `ci_fail_on`, `gate_triggered` and `blockers`. All of these are validated by the shared `CiResultArtifact` schema and contain no secret.   _(observable: agent-runner unit test — artifact contains the fields; artifact JSON does not contain the test key value)_

### Ingest (US-6, US-8)
- AC-34: WHEN the user opens the CI Runs page or an agent's CI tab, or clicks **Refresh**, the system shall sync the relevant installations: all of them for CI Runs, that agent's for the CI tab. For each installation it lists the **20** most recent runs of `.github/workflows/devdigest-review.yml` in the installation repo, using the user's GitHub token.   _(observable: service test with the GitHub mock — list call per installation, limit 20)_
- AC-35: WHEN a listed run is completed and its (repo, run id, run attempt) has not been ingested, the system shall download the run's `devdigest-result` artifact, take `devdigest-result.json` from it, and validate it with `CiResultArtifact`.   _(observable: service test)_
- AC-36: The system shall accept a result only when all of these hold: the run's repository equals the installation repo (case-insensitive); the run's event is `pull_request`; the run's workflow path is `.github/workflows/devdigest-review.yml`; the artifact `repo` equals the installation repo; the artifact `head_sha` equals the run's `head_sha`; and, when the run lists associated PRs, the artifact `pr_number` is one of them.   _(observable: service test — one case per failing condition)_
- AC-37: IF a result's artifact zip exceeds 1 MB, its `devdigest-result.json` exceeds 256 KB or is not valid JSON, or the result fails schema validation or any check in AC-36, THEN the system shall store nothing for that run, and shall report it in the refresh result as `rejected` with the failed check.   _(observable: service test asserts zero rows + reason)_
- AC-38: WHEN a result is accepted, the system shall write one `agent_runs` row (`source='ci'`, `status='done'`) with the installation's agent and workspace, model, provider `openrouter`, duration, cost, findings count and blockers. It shall also write one `ci_runs` row linked to the installation and that agent run, with PR number, head SHA, run start time, job URL, per-severity counts, and status `blocked` (gate triggered), `no_findings` (0 findings) or `succeeded`.   _(observable: integration test against Postgres)_
- AC-39: IF a completed run concluded `failure` or `timed_out` and has no result artifact, THEN the system shall record it as a `ci_runs` row with status `failed`, plus an `agent_runs` row with `source='ci'`, `status='failed'` and error "CI run produced no result artifact". Runs concluded `cancelled` or `skipped` (for example fork PRs) shall be ignored.   _(observable: service test)_
- AC-40: IF a run concluded `success` but its artifact is missing or expired, THEN the system shall store nothing and report it as `skipped` ("artifact unavailable").   _(observable: service test)_
- AC-41: The system shall not store runs that are still queued or in progress. A later refresh ingests them once they complete.   _(observable: service test)_
- AC-42: Ingest shall be idempotent: repeated or concurrent refreshes never create a second row for the same (repo, run id, run attempt). The storage layer enforces this with a uniqueness rule.   _(observable: integration test — two parallel refreshes → one row)_
- AC-43: IF the GitHub API fails for one installation (401/403/404, rate limit, timeout, network), THEN the system shall still process the other installations, keep existing rows unchanged, and return that installation's error in the refresh result. The UI shows it as a non-blocking warning.   _(observable: service test + component test of the warning)_
- AC-44: The server shall expose **no** route that accepts CI results pushed from outside. Results enter only through the pull-based refresh.   _(observable: route inventory test — no CI ingest POST taking an artifact body)_
- AC-45: IF a refresh for the same workspace is already in progress, THEN a second refresh request shall be rejected with a "refresh already in progress" response, and the UI shall keep Refresh disabled while a refresh runs.   _(observable: route test + component test)_

### CI Runs page (US-6)
- AC-46: The sidebar shall show a **CI Runs** item that opens `/ci-runs` and is highlighted while on that route.   _(observable: component test of nav + active key)_
- AC-47: The CI Runs page shall list ingested CI runs newest first. The columns are: Timestamp; Pull request (repo + `#number`, linking to the GitHub PR, plus the short head SHA); Agent; Source ("GitHub Actions"); Duration; Findings (per-severity counts with severity icons, "—" when zero); Cost ("—" when null, never "$0.00" for unknown); Status (Passed / No findings / Blocked / Failed); and a **Job** link to the GitHub run.   _(observable: component test with fixture rows)_
- AC-48: The CI Runs page shall filter by agent, repository and status, combined with AND. The default is all.   _(observable: route test of the query + component test)_
- AC-49: WHILE no CI run exists, the page shall show the empty state "No CI runs yet — Once you export an agent to CI, every automated review shows up here." with a CTA "Set up CI for an agent" that navigates to `/agents`.   _(observable: component test)_
- AC-50: The page header shall show a **Refresh** button and a "Last synced <relative time>" label, in place of the design's "auto-refresh on". The button shows a busy state while syncing, and the toast summarises "N new, N rejected".   _(observable: component test)_

### Agent CI tab (US-5, US-7)
- AC-51: The agent editor shall have a **CI** tab, reachable by the tab bar and by deep link `?tab=ci`.   _(observable: component test — `?tab=ci` renders the CI tab, not Config)_
- AC-52: WHILE the agent has no installation, the CI tab shall show the empty state "Not in CI yet — Deploy this agent to run automatically on every pull request in a repo's CI pipeline." with an **Add to CI** CTA.   _(observable: component test)_
- AC-53: WHILE the agent has installations, the CI tab shall show "CI deployment" with an "Active in N repos" badge, and one row per installation. Each row shows the repo, a "GitHub Actions" badge, the workflow template version and exported agent version, the PR link (or "zip"), and the last run's status with relative time.   _(observable: component test)_
- AC-54: IF an installation's exported agent version or exported `ci_fail_on` differs from the agent's current values, or its workflow template version is older than the current one, THEN its row shall show an **Outdated** badge with the hint "Update CI config to apply".   _(observable: service test of the outdated flag + component test)_
- AC-55: WHEN the user clicks **Update CI config** on an installation, the system shall open the wizard prefilled with that repository and its saved triggers and post mode. Install then re-commits to `devdigest/ci` and reuses the open PR when there is one (AC-16).   _(observable: component test of the prefill; service test of the reuse path)_
- AC-56: The CI tab shall show **Fail CI on** as a 4-option segmented control: Never / Critical / Warning+ / Any. It displays the agent's `ci_fail_on` and, on change, saves through the existing agent update, so the Config tab and the CI tab always show the same value.   _(observable: component test — change on CI tab, Config tab reflects it after refetch)_
- AC-57: The CI tab shall show the agent's **10** most recent CI runs (timestamp, repo + PR, status, findings, cost, job link), plus a link to `/ci-runs` filtered by this agent.   _(observable: component test)_

### Security and data hygiene (US-4, US-8)
- AC-58: The system shall never write the OpenRouter key, the GitHub token, or any other configured secret into any generated file, zip, manifest, installation record, API response or log line.   _(observable: test — configure sentinel secret values, export + zip + preview, assert none of the outputs contain them)_
- AC-59: The export API shall accept edited contents **only** for the workflow file, capped at 64 KB, and shall reject any request that names other paths or adds files.   _(observable: route test — override of `.devdigest/agents/x.yaml` or `../x` → 400)_
- AC-60: All CI routes shall be workspace-scoped: an agent or installation from another workspace yields 404, and ingested rows carry the installation's workspace.   _(observable: route test with two workspaces)_
- AC-61: The system shall render every string that originates from GitHub or an artifact (agent name, PR number, URLs) as plain text. Links are rendered only when they are `https://github.com/` URLs.   _(observable: component test with a `javascript:` URL fixture → rendered as text)_
- AC-62: WHEN the wizard builds the export file set, THE SYSTEM SHALL include `.devdigest/memory.jsonl` — one JSON object per line for each `memory` row of the target repo's studio repo (`scope='repo'`, matching `repo_id`) plus `scope='global'` rows of the workspace, ordered by `created_at`, each `{kind, content, confidence, created_at}` only (never ids of other tables, embeddings, or secrets); an empty file when there are none; shown read-only in Preview and included in the PR and the zip.   _(observable: service unit test on the generated file set)_

## Edge cases

- Target repo does not exist, or the token has read-only access → AC-4.
- No GitHub token configured → AC-5.
- Another agent is already installed in the same repo (the runner would see two manifests and hard-fail) → AC-6.
- The repo already contains a foreign `.devdigest/agents/*.yaml` that the studio does not know about → accepted: no handling (the runner hard-fails with a clear "expected exactly one agent manifest" error in the CI log).
- Agent has zero skills → manifest `skills: []`, no skills files → AC-7, AC-9.
- Linked skill is disabled → excluded → AC-7.
- Skill or agent names that produce colliding or invalid slugs (spaces, unicode, `..`, `/`) → AC-10.
- Agent uses provider `openai` / `anthropic` while the runner only speaks OpenRouter → AC-11.
- User edits the workflow, then changes Configure → AC-15.
- User edits the workflow into something insecure (for example `pull_request_target`) → accepted: no handling. The user is the trusted author of their own repo's workflow; the generated default is secure and the PR is reviewed before merge.
- Re-export of the same agent to the same repo while the `devdigest/ci` PR is still open → AC-16 (reuse), AC-18 (update, no duplicate).
- `devdigest/ci` branch exists from an earlier, merged export → AC-16 (commit fast-forwards or force-updates the branch, then opens a new PR).
- GitHub write fails midway (commit made, PR open failed) → AC-19. The branch may hold an orphan commit; the next attempt reuses the branch.
- Runner bundle not built on the studio machine → AC-20.
- Runner bundle is large: the 1–3 MB text blob is sent in one commit → accepted: no handling beyond surfacing GitHub's error (AC-19).
- The installation PR itself triggers the new workflow (base has no runner yet) → AC-27.
- Repo secret `OPENROUTER_API_KEY` not added yet → AC-28.
- Fork PR → job skipped (AC-23); run concluded `skipped` is ignored by ingest (AC-39).
- A same-repo PR modifies `.devdigest/**` to weaken the gate or swap the runner → it has no effect, because those files come from the base SHA (AC-25). The runner also strips `.devdigest/**` from the reviewed diff (existing behaviour).
- A same-repo PR edits `.github/workflows/devdigest-review.yml` itself (for `pull_request`, GitHub runs the workflow definition from the PR's merge ref) → accepted: no handling. Anyone who can push a same-repo branch already holds write access. Mitigating this with CODEOWNERS or required reviews on `.github/workflows/**` is the repo owner's choice and is documented in the wizard hint.
- Gate triggers: exit 1 with an artifact → the artifact still uploads (AC-30) and ingest records `blocked` (AC-38).
- Runner hard failure: exit 1, no artifact → ingest records `failed` (AC-39).
- Newer push cancels the older run → `cancelled` is ignored (AC-31, AC-39).
- Workflow re-run (same run id, new attempt) → ingested as a separate row keyed by attempt (AC-35, AC-42).
- Artifact expired (past 30 days) or deleted → AC-40.
- Forged or mismatched artifact (wrong repo, wrong SHA, wrong PR, or malformed JSON) → AC-36, AC-37.
- Oversized artifact (zip > 1 MB or JSON > 256 KB) → AC-37.
- Run still in progress at refresh time → AC-41.
- Two tabs click Refresh at once → AC-42, AC-45.
- GitHub rate limit or outage during refresh → AC-43.
- Installation repo renamed or transferred on GitHub → the API follows the redirect, but the run's repository name no longer equals the stored repo, so the run is rejected (AC-36) → accepted: the user re-exports to the new name. `[NEEDS CLARIFICATION]`
- Agent deleted → its installations are removed by cascade. Existing `ci_runs` keep their data with the installation link nulled (existing FK `set null`) → accepted: no handling. Such rows show the agent as "deleted agent".
- Fail CI on changed in the studio after export → it has no effect in CI until the update PR is merged. Shown as Outdated (AC-54).
- The target PR is also imported in the studio → the CI run is **not** linked into the PR page or feed (Feature A territory); it is linked by repo + PR number + SHA on CI Runs only → AC-38. `[NEEDS CLARIFICATION]`

## Non-functional

- **Security (workflow):** AC-21 to AC-28 are mandatory and covered by a golden test of the generated YAML. The LAB security list is fully mapped: least privilege (AC-22), key only from Actions secrets (AC-26, AC-58), `pull_request` not `_target` (AC-21), fork PRs get no secrets (AC-23), PR text is never shell-interpolated (AC-26), SHA-pinned actions (AC-24), artifact without secrets (AC-33), and `.devdigest/**` taken from the base ref (AC-25).
- **Security (ingest):** artifact zip download capped at **1 MB** and extracted JSON at **256 KB**. Larger payloads are rejected unread. Every GitHub call is bounded by the adapter's existing timeout and retry policy. There is no inbound network surface (AC-44).
- **Performance:** with the GitHub mock, Preview responds in **< 500 ms p95** (excluding the GitHub permission check). A refresh of one installation (≤ 20 runs, ≤ 20 artifact downloads) completes in **< 15 s p95** against the real GitHub API. The CI Runs list query returns at most **200** rows per request.
- **Accessibility:** the wizard modal meets WCAG 2.1 AA. It traps focus, Esc closes it, all steps are keyboard-operable, disabled targets expose `aria-disabled`, and status badges carry text, not colour alone.
- **Determinism:** the same agent config and Configure values give byte-identical manifest and workflow (AC-32).

## Cross-module interactions

Modules: **client** (wizard, CI tab, CI Runs) ↔ **server** (new `ci` module + agents/skills data + GitHub adapter + Postgres) ↔ **GitHub** (Git Data/Pulls/Actions APIs, using the user's token) ↔ **target repo's GitHub Actions**, which runs the **agent-runner** bundle (which embeds **reviewer-core** + shared contracts). Neighbour: **Feature A (Multi-Agent Review)**, developed in parallel and merged first. B reads nothing A adds; B only rebases on A.

Failure contract: export is all-or-nothing from the studio's view (AC-19). Ingest is per-installation best-effort (AC-43) and per-run all-or-nothing (AC-37). The runner either produces a verified artifact or nothing (existing hard-fail rule).

```mermaid
sequenceDiagram
  participant U as User (studio UI)
  participant S as Server (ci module)
  participant GH as GitHub API (user token)
  participant A as Target repo Actions
  participant R as agent-runner (base-ref bundle)

  U->>S: Preview(agent, repo, config)
  S->>GH: repo access check (default branch, push)
  S-->>U: files (manifest, skills, runner meta, workflow)
  U->>S: Install (open PR | zip)
  S->>GH: one commit on devdigest/ci + open/reuse PR
  S-->>U: PR URL + installation
  Note over U,GH: user merges PR, adds OPENROUTER_API_KEY secret
  A->>R: pull_request (same-repo) → checkout BASE sha → node .devdigest/runner/index.js
  R->>GH: fetch PR diff, post review/comment (GITHUB_TOKEN)
  R-->>A: exit code (gate) + devdigest-result.json → artifact
  U->>S: open CI Runs / Refresh
  S->>GH: list workflow runs, download artifact zip
  S->>S: validate schema + repo + head SHA + PR
  S-->>U: CI runs (agent_runs source=ci + ci_runs)
```

## Contracts

Shapes only. All changes are additive and land identically in `server/src/vendor/shared/contracts/eval-ci.ts` and `client/src/vendor/shared/contracts/eval-ci.ts`.

**AgentManifest** (studio writes, runner reads): existing fields `name, provider, model, system_prompt, skills[], strategy, ci_fail_on` **+** `version?: int | null` (exported agent version). Older manifests without it stay valid.

**CiResultArtifact** (runner writes, studio reads): existing `findings_count, critical?, warning?, suggestion?, cost_usd|null, duration_ms?, agent, version?, pr_number?` **+** optional-nullable `repo` (`owner/name`), `head_sha` (40-hex), `model`, `agent_version` (int), `ci_fail_on`, `gate_triggered` (bool), `blockers` (int). The studio **requires** `repo` and `head_sha` to accept (AC-36). An artifact from an older bundle without them is rejected with reason "artifact predates verification fields — update CI config".

**CiExportInput** (client → server, preview / PR / zip): `repo` (`owner/name`), `target` (only `gha` accepted; others → 400 "not supported yet"), `triggers` (must include `opened` + `synchronize`; optional `reopened`; **default changes to `['opened','synchronize']`**), `post_as` (`github_review` \| `pr_comment` \| `none`), `workflow_override?: string ≤ 64 KB` (AC-59). The existing `base` becomes ignored/optional (server uses the repo's default branch). `action` keeps `open_pr`; the zip path is its own operation.

**CiFile**: `path, contents, editable` **+** `size_bytes?`, `sha256?`. The runner file is returned with empty `contents` in preview responses.

**CiPreview** (server → client): `files: CiFile[]`, `default_branch`, `notices: string[]` (for example the OpenRouter model notice), `existing_installation_id | null`.

**CiInstallation** (server → client): existing `id, agent_id, repo, target_type, installed_at` **+** `agent_version`, `ci_fail_on` (exported snapshot), `workflow_version`, `runner_sha256`, `triggers[]`, `post_as`, `branch`, `pr_url | null`, `outdated: bool`, `last_run: { status, ran_at } | null`.

**CiExport** (server → client): unchanged shape `{ installation, files, pr_url | null }`.

**CiRunStatus**: `succeeded | failed | no_findings | running` **+ `blocked`** (`running` stays unused by this feature).

**CiRun** (server → client): existing fields **+** `repo`, `head_sha | null`, `agent_id | null`, `agent_run_id | null`, `github_run_id`, `run_attempt`, `critical`, `warning`, `suggestion` (int, nullable), `gate_triggered | null`.

**CiRefreshResult** (server → client): `{ synced_at, ingested: int, skipped: [{ installation_id, run_id, reason }], rejected: [{ installation_id, run_id, reason }], errors: [{ installation_id, repo, message }] }`.

**HTTP surface (all workspace-scoped, all under the user's local session):**
- preview export for an agent: input `CiExportInput` → `CiPreview`
- export (open PR) for an agent: input `CiExportInput` → `CiExport` (existing route name `POST /agents/:id/export-ci`)
- export as zip for an agent: input `CiExportInput` → `application/zip`
- list an agent's installations → `CiInstallation[]`
- list CI runs: query `agent_id?`, `repo?`, `status?`, `limit ≤ 200` → `CiRun[]`
- refresh: input `{ agent_id? }` → `CiRefreshResult`

**Workflow → runner env contract:** `GITHUB_REPOSITORY` (Actions default), `GITHUB_EVENT_PATH` (Actions default), `PR_NUMBER` (from `github.event.pull_request.number` via `env`), `OPENROUTER_API_KEY` (from secrets), `GITHUB_TOKEN` (from `github.token`), `DEVDIGEST_POST_AS`. Artifact name `devdigest-result`, file `devdigest-result.json`, workflow path `.github/workflows/devdigest-review.yml`, branch `devdigest/ci`.

**GitHub capabilities the studio needs:** existing ones (atomic multi-file commit to a branch, open PR, find open PR by head branch) and new ones: (1) repo access, returning default branch and whether the token can push; (2) list a workflow file's runs, returning id, attempt, status, conclusion, event, head SHA, repository full name, workflow path, associated PR numbers, html URL, start/update times; (3) download a run's named artifact as bytes (absent → null).

## Delivery constraints (fan-out rules)

**Implementation budget:** at most **5** implementer agents, **no** test-writer (implementers write their own unit, route and golden tests), fix loop at most **2** iterations. Suggested slicing (the planner decides): (1) contracts + runner artifact + migration; (2) server export (manifest/skills/workflow generation, preview, PR, zip); (3) server ingest + CI-runs listing; (4) client wizard; (5) client CI tab + CI Runs page + nav.

**Owned paths (B may create or edit freely):**
- `server/src/modules/ci/**` (new module) and `server/test/ci-*.test.ts`, `server/test/ci*.it.test.ts`
- `server/src/db/schema/ci.ts`, plus the one new migration generated by `pnpm db:generate` (never hand-edited)
- `agent-runner/src/**`, `agent-runner/insights/INSIGHTS.md`
- `client/src/app/ci-runs/**` (new page)
- `client/src/app/agents/[id]/_components/AgentEditor/_components/CiTab/**`, and the wizard colocated under it, or `client/src/components/ci/**` if both the CI tab and CI Runs need it
- `client/src/lib/hooks/ci.ts`, `client/messages/en/ci.json`

**Shared files: who may change them**

| File | Rule |
|---|---|
| `server/src/vendor/shared/contracts/eval-ci.ts` + client copy | **B owns.** Additive only, both copies identical. A does not edit. |
| `server/src/vendor/shared/contracts/{findings,reviews,trace}.ts` + client copies, finding-attribution fields | **A owns.** B must not edit. |
| `server/src/vendor/shared/index.ts` / contracts barrel (both copies) | Append-only by either; conflicts resolved by B at rebase. |
| `server/src/vendor/shared/adapters.ts` (`GitHubClient` port), `server/src/adapters/github/octokit.ts`, `server/src/adapters/mocks.ts` | B may **append** new methods only; must not change existing signatures. |
| `server/src/modules/index.ts` | Each feature adds exactly one import + one registry entry. B resolves the conflict at rebase. |
| `client/src/vendor/ui/nav.ts` (sidebar items) and `client/src/components/app-shell/**` | Each feature adds only its own nav item (B: `ci-runs`). B resolves the conflict at rebase. B does not otherwise edit the app shell (the `ci-runs` active key already exists). |
| `client/src/app/agents/[id]/_components/AgentEditor/constants.ts` (`TABS`), `client/src/app/agents/[id]/page.tsx` (`VALID_TABS`), `AgentEditor.tsx` (tab switch) | **B owns** the one-line additions for the `ci` tab. |
| `client/src/lib/api.ts` | Neither feature edits it. B uses the existing `api.*` / `API_BASE` (the zip download uses `API_BASE`). |
| `client/src/lib/hooks/index.ts` barrel | Append-only. |
| Multi-run service, PR feed, PR page (`server/src/modules/reviews/**`, `server/src/modules/pulls/**`, `client/src/app/repos/[repoId]/pulls/**`) | **A's territory. B must not edit.** |
| `server/src/db/migrations/**` | Generated only. After rebasing on A, B **deletes its own un-merged generated migration and regenerates it** on top of A's, so numbering and the journal stay linear, and then recreates `devdigest_ci`. |

**Merge order:** A (`feat/multi-agent-review`) merges to `main` **first**. B rebases `feat/export-to-ci` on the new `main`, resolves only the expected conflicts (module registry line, nav item, barrels, migration regeneration), re-runs every verification command below, then merges.

**Verification commands (all must pass before merge):**
- `cd agent-runner && pnpm typecheck && pnpm test && pnpm build`
- `cd server && pnpm typecheck && pnpm test && pnpm verify:l06` (the eval/CI contracts file changed, and `verify:l06` includes contract parity)
- `cd server && pnpm vitest run test/ci` (CI module unit, route and golden tests), plus the ingest integration test with Docker (`*.it.test.ts`)
- `cd client && pnpm typecheck && pnpm test`
- `diff server/src/vendor/shared/contracts/eval-ci.ts client/src/vendor/shared/contracts/eval-ci.ts` → no output
- `cd server && npm run depcruise`, if the script exists (onion gate: no new `error`)
- Manual E2E (LAB flow): export to a throwaway repo → merge PR → add `OPENROUTER_API_KEY` secret → open a test PR with a critical issue under Fail CI on = critical → red check → Refresh on CI Runs shows the run as `Blocked` with repo, PR and SHA.

**Runtime isolation (B):** Postgres database **`devdigest_ci`** in the shared Docker container `devdigest-postgres`. Credentials follow the default `DATABASE_URL` pattern in `server/src/platform/config.ts` (`postgres://devdigest:devdigest@localhost:5432/<db>`); do not read `.env`. API on **3202**, web on **3203**.
- create DB once: `docker exec devdigest-postgres createdb -U devdigest devdigest_ci`
- server (one shell): `cd server && export DATABASE_URL=postgres://devdigest:devdigest@localhost:5432/devdigest_ci API_PORT=3202 WEB_PORT=3203 && pnpm db:migrate && pnpm db:seed && pnpm dev`. `WEB_PORT` must be 3203 so the CORS allow-list (`config.ts`) admits the web origin. Explicit env vars take precedence over `.env`.
- web: `cd client && NEXT_PUBLIC_API_BASE=http://localhost:3202 pnpm exec next dev -p 3203`
- Do not use `./scripts/dev.sh` (fixed ports 3000/3001 and the default DB).

## Inputs provenance

| Fact / decision | Source | How it was obtained |
|---|---|---|
| Wizard steps Target → Preview → Configure → Install; GHA main path, other targets disabled; Preview file set; Configure triggers and publish modes; Install = PR on `devdigest/ci` or zip | `docs/designs/l07/LAB.md` Feature B; `docs/designs/l07/screen_export.jsx` | read in file |
| CI Runs columns, empty state copy, Refresh | `docs/designs/l07/screen_cizruns.jsx`, `data2.jsx` (`CI_RUNS`) | read in file |
| CI tab layout, "Not in CI yet" copy, Fail CI on control, "Update CI config", "Add repository" | `docs/designs/l07/screen_agents.jsx` (`CITab`) | read in file |
| Fail CI on has **4** options (design shows 3) | task brief; `CiFailOn` in `contracts/knowledge.ts:205`; `agents.ci_fail_on` | stated by caller + read in file |
| Workflow security list + Extra "`.devdigest/**` from BASE ref" | LAB.md Feature B; task brief | read in file / stated by caller |
| Pull-based ingest, no inbound endpoint, Refresh + refresh-on-open, no poller | task brief; LAB.md ("pull the run artifact from the GitHub API with the user's token") | stated by caller |
| No server `ci/` module in this fork | `ls server/src/modules`, `server/src/modules/index.ts` | read in file |
| Existing CI contracts and tables | `contracts/eval-ci.ts`, `db/schema/ci.ts`, `db/schema/runs.ts` | read in file |
| `commitFiles` / `openPullRequest` / `findOpenPr` exist, using the user's `GITHUB_TOKEN` | `vendor/shared/adapters.ts:152-180`, `adapters/github/octokit.ts:303-405`, `platform/container.ts:173` | read in file |
| Runner: one manifest, slug regex, fork refusal, artifact before post, `DEVDIGEST_POST_AS`, exit codes, strips `.devdigest/**` | `agent-runner/README.md`, `src/run.ts`, `src/manifest.ts`, `src/skills.ts` | read in file |
| `post_as` must be threaded via workflow env | `agent-runner/insights/INSIGHTS.md` (Open Questions, 2026-07-08) | read in file |
| Artifact lacks repo/SHA → extend it | `agent-runner/src/artifact.ts` | read in file; decision inferred — confirm |
| Runner bundle = local `pnpm build` output, not committed | `agent-runner/.gitignore` (`dist/`), README | read in file; decision inferred — confirm |
| CI runs not linked into PR feed (`agent_runs.pr_id` left null) | LAB boundary "do not touch multi-run service or PR feed" | inferred — confirm |
| One agent per repo | runner `findManifestPath` requires exactly one manifest | read in file; scope decision inferred — confirm |
| `memory.jsonl` exported | LAB Preview list names it | orchestrator decision |
| Non-openrouter provider → `<provider>/<model>` | runner always uses `OpenRouterProvider` (`agent-runner/src/index.ts:39`) | read in file; mapping inferred — confirm |
| Thresholds: 20 runs/installation, 10 runs on CI tab, 1 MB zip / 256 KB JSON, 64 KB workflow, 30-day retention, 15-min timeout | none — simplest sensible defaults | inferred — confirm |
| AgentEditor needs both `TABS` and `VALID_TABS` | `client/INSIGHTS.md` (2026-06-18) | read in file |
| `fflate` available | `server/package.json`; `server/INSIGHTS.md` (Skills L02) | read in file |
| `agent_runs.status` values `done`/`failed` | `server/src/modules/reviews/run-executor.ts:82,355` | read in file |
| Owned paths, shared-file rules, merge order, DB/ports | shared fan-out rules (`common.md`) + task brief | stated by caller |
| Implementation budget ≤ 5 implementers, no test-writer, ≤ 2 fix iterations | task brief | stated by caller |

## Untrusted inputs

- **PR diff, title, body, comments** (in CI): handled by the existing runner. They are wrapped by `wrapUntrusted()` via `assemblePrompt`, and the `groundFindings()` gate is mandatory. The generated workflow never interpolates them into shell (AC-26).
- **PR-head repository content**: the runner, manifest and skills that execute always come from the base SHA (AC-25). The head is only read as a diff.
- **Workflow-run metadata and the `devdigest-result.json` artifact** (in the studio): treated as data. They are size-capped, `CiResultArtifact`-validated, cross-checked against GitHub's own run metadata and the installation (AC-36, AC-37), and never executed or rendered as HTML (AC-61).
- **Repository name typed by the user**: format-validated (AC-3) and permission-checked (AC-4).
- **User-edited workflow**: trusted author content, but limited to that one path and size (AC-59).
- **Agent system prompt and skill bodies**: workspace-authored content exported verbatim. They are not executed by the studio. In CI they are the agent's instructions, as in a local run.

## Open questions

- [NEEDS CLARIFICATION: Runner bundle delivery — default: the server reads the locally built, git-ignored `agent-runner/dist/index.js` (`pnpm build`) and fails clearly when it is missing. Alternative: commit `dist/` (root `.gitignore` already whitelists it, but `agent-runner/.gitignore` ignores it).]
- [NEEDS CLARIFICATION: Linking CI runs to an imported studio PR — default: `agent_runs.pr_id` stays null and CI runs appear only on CI Runs / CI tab, so the PR feed (Feature A) is untouched.]
- [NEEDS CLARIFICATION: One agent per repo — default: block a second, different agent for the same repo (AC-6). Multi-agent CI would need runner support for several manifests.]
- RESOLVED (orchestrator): `.devdigest/memory.jsonl` IS exported (AC-62) because the course's Preview step lists it; the runner does not read it yet.
- [NEEDS CLARIFICATION: Non-OpenRouter agents — default: the manifest model becomes `<provider>/<model>` with a Preview notice (AC-11). Alternative: block export for non-OpenRouter agents.]
- [NEEDS CLARIFICATION: Step order — the design puts Preview before Configure. Default: keep that order and regenerate the workflow, with a notice, when Configure changes (AC-15).]
- [NEEDS CLARIFICATION: Numeric defaults — 20 runs per installation per refresh, 10 runs on the CI tab, 30-day artifact retention, 15-min job timeout, 1 MB / 256 KB artifact caps, 64 KB workflow cap.]
- [NEEDS CLARIFICATION: Zip exports also create an installation record (pr_url null), so their runs can be ingested — default: yes.]
- [NEEDS CLARIFICATION: Renamed or transferred target repos — default: runs are rejected on repo mismatch, and the user re-exports.]
- [NEEDS CLARIFICATION: AC-36 assumes GitHub reports a `pull_request` workflow run's `head_sha` as the PR head commit (not the merge commit that `GITHUB_SHA` points to). The runner records `pull_request.head.sha`. The implementer must confirm this against the Actions API before relying on the equality check. Fallback: compare against the run's associated PR head SHA.]
- [NEEDS CLARIFICATION: Exact action SHAs (checkout, setup-node, upload-artifact) — the implementer must resolve each to the commit SHA of a current release tag and verify it against GitHub at implementation time. Major versions: checkout v4, setup-node v4 with Node 20, upload-artifact v4.]

## Merge order and shared files

_Added 2026-12-23, after the merge, on mentor review: this belongs in the spec before the fan-out starts._

Order: `agent-runner` (PR #16) first, then **Multi-Agent Review** (PR #17), then **Export to CI** (PR #18),
which rebases onto #17. This feature goes second, so its migration was regenerated as `0017`.

Files both features change, and the rule for each:

| File | Expected conflict | Rule for the second branch |
|---|---|---|
| `client/src/vendor/ui/nav.ts` | two new sidebar items | keep both entries |
| `server/src/modules/index.ts` | two new module registrations | keep both lines |
| `server/src/db/migrations/meta/_journal.json` | both features generate the next migration number | drop the second branch's migration and run `pnpm db:generate` again after rebasing; never edit by hand |

