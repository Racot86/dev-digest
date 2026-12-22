# Implementation Plan: Export to CI (L07 Feature B)

## Orchestrator decisions (binding — override anything below that conflicts)
1. **Runner module type:** AC-7's file list also includes `.devdigest/runner/package.json` containing exactly `{"type":"module"}` (copied from the ncc build output). Only `index.js` + that `package.json` are shipped; unused chunks are not.
2. **No new test files** from implementers (course workflow). Proof = existing suites + typecheck + throwaway scripts outside the repo + the orchestrator's manual checks. The spec's test-file verification lines do not apply.
3. **Status codes:** request-validation errors are 422 (project convention, `server/src/app.ts:130`); "target not supported" is 400. Read AC-59's "400" as "4xx".
4. **Actions = latest majors, Node 22** (verified by the orchestrator 2026-12-15, `gh api repos/actions/<a>/commits/<tag>`, lightweight tags → commits):
   - `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1`
   - `actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0` with `node-version: 22`
   - `actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2`
   T3 re-verifies these with the same command before writing them; the v4 SHAs listed further down are superseded.
5. **Workflow-scope notice:** Preview shows a notice that the token needs workflow write permission; Install surfaces GitHub's error (AC-19). No extra check.
6. **Feature A removes** the unused `Conflict`, `ConflictTake`, `AgentColumnFinding` types from `contracts/observability.ts`. B must not import them.

## Overview
Build the studio half of "Export to CI". An agent is exported to a GitHub repo's Actions as one
commit on `devdigest/ci` plus a PR, or as a zip. The files are a manifest, skills, `memory.jsonl`,
the locally built `agent-runner` bundle, and a least-privilege, SHA-pinned workflow. CI results come
back by pull-based ingest of the `devdigest-result` artifact and show on a new CI Runs page and an
agent CI tab. The runner gets a small additive artifact change so ingest can verify repo and commit
SHA. Source: the spec below. Nothing here changes scope.

## Execution mode
multi-agent (parallel) — set by the orchestrator. At most 5 implementer tasks, non-overlapping
Owned paths, no test-writer, and implementers add **no new test files**. Each implementer
self-verifies with the package's existing tests, typecheck/build and throwaway probe scripts kept
**outside the repo** (session scratchpad). Fix loop: at most 2 iterations.

## Spec
- Source: `specs/export-to-ci.md` (Spec ID SPEC-2026-12-15-export-to-ci). Its NEEDS CLARIFICATION
  defaults are accepted as written; its delivery constraints are binding.
- ACs covered: AC-1 … AC-62 (traceability matrix at the end).

## Technical recommendations (no scope change; orchestrator decides)
1. **Runner bundle is ESM and needs a module type.** The current ncc output
   (`agent-runner/dist/`) is `index.js` (1.58 MB, ESM: `import { createRequire } from "module"`),
   plus `package.json` = `{"type":"module"}`, plus a lazy chunk `300.index.js`. The chunk is
   openai's `fileFromPath`, which a review never loads. When `index.js` is copied alone to
   `.devdigest/runner/index.js` (AC-7), it runs only through Node's module-syntax detection
   (Node ≥ 20.19 / 22.7), and only if the target repo's root `package.json` does not declare
   `"type": "commonjs"`. Most robust fix: also export `.devdigest/runner/package.json`
   (`{"type":"module"}`). That changes AC-7's exact file list, so it is a **spec change** (see the
   final report). Until it is approved, T3 follows AC-7 literally.
2. **Action majors.** The latest releases are checkout/setup-node/upload-artifact **v7**. The spec
   default is v4 (Node 20 action runtime, past EOL). AC-24 only requires SHA pins. Recommend the
   v7 majors plus `node-version: 22`. The plan pins the spec-default v4 (SHAs below) unless the
   orchestrator amends.
3. **PAT `workflow` scope.** Writing `.github/workflows/*` through the Git Data API needs a classic
   PAT with `workflow` scope, or a fine-grained token with "Workflows: write". AC-4's push check does
   not detect this. The failure surfaces through AC-19 (GitHub's reason). T3 adds a Preview
   **notice** when the `X-OAuth-Scopes` header is present and lacks `workflow`. This is a notice
   only, not a new gate.
4. **Validation status code.** The project returns **422** for schema/body violations
   (`server/src/app.ts:130-160`). AC-59 says 400. Plan: `.strict()` body schemas get 422 by
   convention (extra keys, path overrides, oversize); the service-level "target not supported" gets
   400. Spec wording should say "4xx".
5. **Single source of constants.** Workflow path, artifact name, branch, caps and template version
   live once in `server/src/modules/ci/constants.ts` (T1). Both server tasks read them, so export
   and ingest can never drift.

## Affected modules & contracts
- **server** — new module `modules/ci/` (export, installations, ingest, CI-runs list); `GitHubClient`
  port + Octokit adapter + mock gain 3 appended methods; `db/schema/ci.ts` extended + one generated
  migration; `modules/index.ts` gets one entry `ci`; `server/package.json` gains `yaml` (via pnpm).
- **agent-runner** — the artifact records `repo`, `head_sha`, `model`, `agent_version`,
  `ci_fail_on`, `gate_triggered` and `blockers`; the manifest accepts `version`.
- **client** — CI tab + Export wizard, `/ci-runs` page, nav item, `lib/hooks/ci.ts`, strings in
  `messages/en/ci.json` (namespace already exists; `agents.json` already has `editor.tabs.ci`).
- **Contracts (additive, both vendored copies identical, owned by T1):**
  `contracts/eval-ci.ts` — `AgentManifest.version`, `CiResultArtifact` +7 fields, `CiExportInput`
  (repo regex, triggers enum + default `['opened','synchronize']` + required pair refine,
  `workflow_override` ≤ 64 KB, `base` optional/ignored, `.strict()`), `CiFile` + `size_bytes?`,
  `sha256?`, new `CiPreview`, `CiInstallation` + snapshot fields + `outdated` + `last_run`,
  `CiRunStatus` + `blocked`, `CiRun` + identity/severity fields, new `CiRunsQuery`,
  `CiRefreshInput`, `CiRefreshResult`. `adapters.ts` (both copies are identical today) — new types
  `RepoAccess`, `WorkflowRunMeta`, `RunArtifactResult` + 3 appended `GitHubClient` methods.
  **Existing fields are never narrowed** (`CiRun.status` stays `string | null`; the client maps
  known values).

### HTTP surface (binding for T3/T4/T5; all workspace-scoped via `getContext`)
| Method + path | Body / query | Response | Owner |
|---|---|---|---|
| `POST /agents/:id/export-ci/preview` | `CiExportInput` | `CiPreview` (includes the repo access check, AC-4) | T3 |
| `POST /agents/:id/export-ci` | `CiExportInput` | `CiExport` (open PR) | T3 |
| `POST /agents/:id/export-ci/zip` | `CiExportInput` | `application/zip`, `Content-Disposition: attachment; filename="devdigest-ci-<agent-slug>.zip"` | T3 |
| `GET /agents/:id/ci-installations` | — | `CiInstallation[]` | T3 |
| `GET /ci-runs` | `CiRunsQuery` (`agent_id?`, `repo?`, `status?`, `limit` ≤ 200, default 50) | `CiRun[]` newest first | T4 |
| `POST /ci-runs/refresh` | `CiRefreshInput` `{ agent_id? }` | `CiRefreshResult`; **409** `refresh_in_progress` | T4 |

Typed error codes the client maps (`{ error: { code, message } }`): `github_token_missing` (400,
AC-5), `repo_not_writable` (400, AC-4), `repo_has_other_agent` (409, AC-6), `target_not_supported`
(400), `runner_bundle_missing` (500, AC-20), `github_write_failed` (502, message = GitHub's reason,
AC-19), `refresh_in_progress` (409, AC-45), `not_found` (404, AC-60).

## Architecture changes
- `server/src/modules/ci/` follows onion layering. `*.routes.ts` is transport (Zod schema → service);
  `export.service.ts` / `ingest.service.ts` are application; `installations.repository.ts` /
  `runs.repository.ts` are infrastructure (the only files touching `db/schema` + drizzle);
  `manifest.ts`, `slug.ts`, `workflow.ts`, `verify.ts` are pure functions. GitHub is reached only
  through `container.github()`. Agents/skills go through `container.agentsRepo`; no import of
  `modules/agents/*`.
- `ci/routes.ts` is a composite plugin that registers `export.routes.ts` and `runs.routes.ts`. T1
  creates both as empty plugins, so T3 and T4 own disjoint files and still run in parallel.
- Client: `/ci-runs` is an App Router page (thin RSC shell → `"use client"` view). The CI tab and
  the wizard are client components colocated under `AgentEditor/_components/CiTab/`. UI shared by
  the tab and the page (status badge, findings cell, safe GitHub link) goes in
  `client/src/components/ci/`.

```mermaid
flowchart LR
  T1[T1 Foundation: contracts, schema+migration, GitHub port, ci skeleton] --> T2[T2 Runner artifact]
  T1 --> T3[T3 Server export + installations]
  T1 --> T4[T4 Server ingest + CI-runs list]
  T1 --> T5[T5 Client wizard, CI tab, CI Runs, nav]
```

## Phased tasks

### Phase 1 — Foundation (runs alone)

- **T1 — Contracts, DB, GitHub port, CI module skeleton**
  - **Action:**
    1. `contracts/eval-ci.ts` (server copy, then copy byte-identically to client) — the additive
       changes listed under *Contracts*. Details:
       - `AgentManifest.version: z.number().int().nullish()`.
       - `CiResultArtifact`: `repo: z.string().regex(/^[^/\s]+\/[^/\s]+$/).nullish()`,
         `head_sha: z.string().regex(/^[0-9a-f]{40}$/).nullish()`, `model`, `agent_version` (int),
         `ci_fail_on: CiFailOn.nullish()`, `gate_triggered` (bool), `blockers` (int), all nullish.
       - `CiExportInput`: `repo` regex `^[A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100}$`;
         `triggers: z.array(z.enum(['opened','synchronize','reopened'])).default(['opened','synchronize'])`
         refined to contain both `opened` and `synchronize`; `workflow_override: z.string().max(65536).optional()`;
         `base` optional; keep `action`; `.strict()`.
       - `CiPreview`: `{ files, default_branch, notices, existing_installation_id }`.
       - `CiInstallation` + `agent_version`, `ci_fail_on`, `workflow_version`, `runner_sha256`,
         `triggers`, `post_as`, `branch`, `pr_url`, `outdated`, `last_run`.
       - `CiRunStatus` + `blocked`.
       - `CiRun` + `repo`, `head_sha`, `agent_id`, `agent_run_id`, `github_run_id`, `run_attempt`,
         `critical`, `warning`, `suggestion`, `gate_triggered`.
       - `CiRunsQuery` (coerced numbers, limit ≤ 200), `CiRefreshInput`, `CiRefreshResult`.
    2. `vendor/shared/adapters.ts` (both copies, identical) — **append**:
       - `RepoAccess { full_name; default_branch; can_push; token_scopes: string[] | null }`
       - `WorkflowRunMeta { id; run_attempt; status; conclusion; event; head_sha; repo_full_name; path; pr_numbers: number[]; html_url; run_started_at; updated_at }`
       - `RunArtifactResult = {kind:'ok',bytes:Uint8Array} | {kind:'missing'} | {kind:'expired'} | {kind:'too_large',size:number}`
       - `GitHubClient` gains `getRepoAccess(repo): Promise<RepoAccess | null>` (404 → null),
         `listWorkflowRuns(repo, workflowFile, limit): Promise<WorkflowRunMeta[]>`, and
         `downloadRunArtifact(repo, runId, name, maxBytes): Promise<RunArtifactResult>`.
       - Existing signatures are untouched.
    3. `adapters/github/octokit.ts` — implement the three methods with the existing
       `withRetry(withTimeout(…, TIMEOUT))` pattern:
       - `getRepoAccess`: `rest.repos.get`; read `permissions.push`, `default_branch`, `full_name`,
         and the `x-oauth-scopes` header.
       - `listWorkflowRuns`: `rest.actions.listWorkflowRuns({ workflow_id: 'devdigest-review.yml', per_page: limit })`;
         `pull_requests[].number` → `pr_numbers`; strip any `@ref` suffix from `path`.
       - `downloadRunArtifact`: `rest.actions.listWorkflowRunArtifacts({ run_id, name })`, then
         check `expired` and `size_in_bytes > maxBytes` **before** downloading; then
         `rest.actions.downloadArtifact({ archive_format: 'zip' })` → `Uint8Array`.
    4. `adapters/mocks.ts` — append `MockGitHubOptions` fields: `repoAccess`
       (`RepoAccess | null`, default push=true, default_branch `main`); `workflowRuns`
       (`Record<string, WorkflowRunMeta[]>` by repo); `artifacts`
       (`Record<number, Uint8Array | 'expired'>`); `failRepos` (`Record<string, Error>`, thrown
       from `listWorkflowRuns`); `failOpenPr` (Error). Add mock methods. Add recording arrays
       `listRunCalls` and `downloadCalls`. Keep the existing `committed` / `openedPrs` recorders.
    5. `db/schema/ci.ts`:
       - `ci_installations` + `agent_version int`, `ci_fail_on text`, `workflow_version int`,
         `runner_sha256 text`, `triggers jsonb`, `post_as text`, `branch text`, `pr_url text`,
         `updated_at timestamptz default now() not null`; `uniqueIndex('ci_installations_agent_repo_uq').on(agentId, repo)`.
       - `ci_runs` + `workspace_id uuid → workspaces (cascade)`, `agent_run_id uuid → agent_runs (set null)`,
         `repo text`, `head_sha text`, `github_run_id bigint (mode number)`, `run_attempt int`,
         `critical/warning/suggestion int`, `gate_triggered boolean`;
         `uniqueIndex('ci_runs_repo_run_attempt_uq').on(repo, githubRunId, runAttempt)`;
         `index('ci_runs_ws_ran_idx').on(workspaceId, ranAt)`.
       - All new columns are nullable (or defaulted), so existing rows stay valid.
       - Then `cd server && pnpm db:generate` (never hand-edit).
    6. `modules/ci/constants.ts`: `CI_BRANCH='devdigest/ci'`, `WORKFLOW_FILE='devdigest-review.yml'`,
       `WORKFLOW_PATH='.github/workflows/devdigest-review.yml'`, `ARTIFACT_NAME='devdigest-result'`,
       `ARTIFACT_FILE='devdigest-result.json'`, `WORKFLOW_TEMPLATE_VERSION=1`,
       `MAX_ARTIFACT_ZIP_BYTES=1_048_576`, `MAX_RESULT_JSON_BYTES=262_144`,
       `MAX_WORKFLOW_BYTES=65_536`, `RUNS_PER_INSTALLATION=20`, `CI_RUNS_LIST_MAX=200`,
       `PR_TITLE='Add DevDigest CI review'`.
    7. `modules/ci/routes.ts` (composite: registers `./export.routes.js` and `./runs.routes.js`);
       create both children as empty default-export plugins. `modules/index.ts`: one import + one
       entry `ci`.
  - **Module:** server (+ client vendored contracts) · **Type:** backend
  - **Skills to use:** zod, drizzle-orm-patterns, postgresql-table-design, onion-architecture, fastify-best-practices, typescript-expert
  - **Owned paths:** `server/src/vendor/shared/contracts/eval-ci.ts`, `client/src/vendor/shared/contracts/eval-ci.ts`, `server/src/vendor/shared/adapters.ts`, `client/src/vendor/shared/adapters.ts`, `server/src/adapters/github/octokit.ts`, `server/src/adapters/mocks.ts`, `server/src/db/schema/ci.ts`, `server/src/db/migrations/0016_*.sql` + `server/src/db/migrations/meta/**` (generated only), `server/src/modules/ci/routes.ts`, `server/src/modules/ci/constants.ts`, `server/src/modules/ci/export.routes.ts` (stub; handed to T3), `server/src/modules/ci/runs.routes.ts` (stub; handed to T4), `server/src/modules/index.ts`
  - **Depends-on:** none
  - **Risk:** medium (shared files with Feature A; migration regeneration at rebase)
  - **Known gotchas:**
    - The vendored copies are hand-synced and the parity test checks `eval-ci.ts`
      (`server/test/eval-contract-parity.test.ts:14`). `adapters.ts` has a client twin too (identical
      today).
    - `AgentManifest.skills` uses a nullish→[] transform; do not change it
      (`contracts/eval-ci.ts:79-82`).
    - `commitFiles` force-updates an existing branch (`octokit.ts:373-380`); keep it unchanged.
    - Migrations are generated only (root `CLAUDE.md`); the latest is `0015_abnormal_quentin_quire.sql`.
    - Rate-limit/timeout semantics come from `platform/resilience.ts` (`octokit.ts:16`).
    - agent-runner type-checks against the **server** shared copy (`agent-runner/insights/INSIGHTS.md`,
      tsconfig alias), so contract errors break T2.
  - **Acceptance (AC-9 schema, AC-33 schema, AC-42 storage key, AC-59 schema, foundations for all):**
    - `cd server && pnpm typecheck && pnpm test && pnpm verify:l06` → green.
    - `cd client && pnpm typecheck` → green.
    - `diff server/src/vendor/shared/contracts/eval-ci.ts client/src/vendor/shared/contracts/eval-ci.ts` → no output.
    - `diff server/src/vendor/shared/adapters.ts client/src/vendor/shared/adapters.ts` → no output.
    - `ls server/src/db/migrations/*.sql | wc -l` grows by exactly 1, and the new SQL contains
      `ci_runs_repo_run_attempt_uq` and `ci_installations_agent_repo_uq`.
    - `docker exec devdigest-postgres createdb -U devdigest devdigest_ci` (ignore "already exists"),
      then `cd server && DATABASE_URL=postgres://devdigest:devdigest@localhost:5432/devdigest_ci pnpm db:migrate && … pnpm db:seed` → both exit 0.
    - `cd agent-runner && pnpm typecheck` still exits 0.
    - Probe (scratchpad, `cd server && pnpm exec tsx <probe>.ts`):
      `CiExportInput.safeParse({repo:'a/b', triggers:['reopened']}).success === false`;
      `CiExportInput.safeParse({repo:'a/b', files:[]}).success === false`;
      `CiResultArtifact.safeParse({findings_count:0,cost_usd:null,agent:'x'}).success === true`.

### Phase 2 — Parallel (T2, T3, T4, T5 run concurrently; owned paths are disjoint)

- **T2 — Runner artifact fields**
  - **Action:**
    - `context.ts`: add `headSha: string | null` from `pull_request.head.sha` in the event payload.
    - `artifact.ts`: extend `BuildResultArtifactInput` with `repo` (`owner/name`), `headSha`,
      `model`, `agentVersion`, `ciFailOn`, `gateTriggered`, `blockers`, and write them as `repo`,
      `head_sha`, `model`, `agent_version`, `ci_fail_on`, `gate_triggered`, `blockers`.
      `version` stays `RUNNER_VERSION`.
    - `run.ts:147`: pass `${ctx.owner}/${ctx.repo}`, `ctx.headSha`, `manifest.model`,
      `manifest.version ?? null`, `manifest.ci_fail_on`, `triggered`, `blockers`.
    - No other behaviour changes, no env values copied into the artifact, and no new test files.
      Existing tests stay unedited if possible: the fields are additive and nullable.
  - **Module:** agent-runner · **Type:** runner
  - **Skills to use:** typescript-expert, zod, security
  - **Owned paths:** `agent-runner/**` (source only; `dist/` stays git-ignored)
  - **Depends-on:** T1
  - **Risk:** low
  - **Known gotchas:**
    - Narrow results on `result.artifact === null`, not on `error` (`agent-runner/src/index.ts:52`, INSIGHTS).
    - `pnpm typecheck` needs `reviewer-core/node_modules` installed (INSIGHTS "What Doesn't Work").
    - The artifact is written before posting (`run.ts:146-156`); keep that order.
    - Hard-fail writes no artifact (`run.ts:172`).
  - **Acceptance (AC-33):**
    - `cd agent-runner && pnpm typecheck && pnpm test && pnpm build` → green; the test count is still 25.
    - `ls agent-runner/dist/index.js` exists.
    - Probe: `buildResultArtifact({...,repo:'o/r',headSha:'a'.repeat(40),model:'m',agentVersion:3,ciFailOn:'critical',gateTriggered:true,blockers:1})`
      returns those fields and `CiResultArtifact.safeParse` succeeds.
    - `grep -n "OPENROUTER_API_KEY\|GITHUB_TOKEN" agent-runner/src/artifact.ts` → no matches.

- **T3 — Server export: manifest, skills, memory, workflow, preview, PR, zip, installations**
  - **Action:** fill `export.routes.ts` and add the files below.
    - `slug.ts`: `toSlug(name)` — NFKD, strip diacritics, lowercase, non-`[a-z0-9]` runs → `-`,
      trim `-`, fallback `agent`/`skill`, result must match `^[a-z0-9][a-z0-9_-]*$`.
      `uniqueSlugs(names)` appends `-2`, `-3`… (AC-10).
    - `manifest.ts`: build an `AgentManifestInput` from agent + enabled linked skills in link order
      (via `container.agentsRepo.linkedSkills`, filtered by `.skill.enabled`). Model mapping: if
      the provider ≠ `openrouter` and the model has no `/`, use `<provider>/<model>` and add a notice
      (AC-11). `provider: 'openrouter'`, `version: agent.version`. Serialize with `yaml`
      (`pnpm add yaml@^2` in server) using a fixed key order. Self-check
      `AgentManifest.parse(YAML.parse(out))` before returning (AC-9).
    - `memory-export.ts` (pure) + a query in `installations.repository.ts`: `memory` rows with
      `scope='repo'` for the studio repo whose `repos.full_name` matches the target
      case-insensitively, plus `scope='global'` rows of the workspace, ordered by `created_at`.
      Each line is `JSON.stringify({kind, content, confidence, created_at})`, joined with `\n`
      plus a trailing `\n`; an empty string when there are no rows (AC-62).
    - `bundle.ts`: read `new URL('../../../../agent-runner/dist/index.js', import.meta.url)`
      (overridable through a constructor option for probes) → `{contents, size_bytes, sha256}`.
      A missing file throws `runner_bundle_missing` with the exact AC-20 message.
    - `workflow.ts`: a pure, deterministic string template (no YAML library), built from
      `{agentName, agentVersion, triggers, postAs}`:
      - Header comment: `# DevDigest CI review — workflow template v1 — agent "<name>" v<version>`.
      - `on: pull_request: types: [...]`; `permissions: {contents: read, pull-requests: write}`;
        `concurrency: {group: devdigest-review-${{ github.event.pull_request.number }}, cancel-in-progress: true}`.
      - Job `review`: `if: github.event.pull_request.head.repo.full_name == github.repository`,
        `runs-on: ubuntu-latest`, `timeout-minutes: 15`.
      - Steps:
        1. `actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0` with
           `ref: ${{ github.event.pull_request.base.sha }}` and `persist-credentials: false`.
        2. `actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0` with
           `node-version: 20`.
        3. Guard step `id: guard`: if `.devdigest/runner/index.js` is missing, print
           `::notice::DevDigest is not installed on the base branch yet — skipping` and set
           `installed=false`; otherwise `installed=true`.
        4. Runner step `if: steps.guard.outputs.installed == 'true'`. Its `env:` has
           `OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}` (the only `secrets.` reference),
           `GITHUB_TOKEN: ${{ github.token }}`, `PR_NUMBER: ${{ github.event.pull_request.number }}`
           and `DEVDIGEST_POST_AS: <post_as>`. Its `run:` fails with
           `::error::Repository secret OPENROUTER_API_KEY is not set …` when the variable is empty,
           then runs `node .devdigest/runner/index.js`. No `continue-on-error`.
        5. `actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02 # v4.6.2` with
           `if: always() && steps.guard.outputs.installed == 'true'`, `name: devdigest-result`,
           `path: devdigest-result.json`, `if-no-files-found: ignore`, `retention-days: 30`.
      - **Before writing the pins**, re-verify each SHA with
        `gh api repos/actions/<name>/git/ref/tags/<tag>`. If `object.type == "tag"`, dereference
        through `gh api repos/actions/<name>/git/tags/<sha>`. On 2026-12-15 all three resolved
        directly to the commit SHAs above.
    - `export.service.ts`:
      - `buildFileSet(ws, agentId, input)`: the agent must exist in the workspace, else 404. Only
        `target=gha` is accepted (else 400). Files in order: manifest, skills,
        `.devdigest/memory.jsonl`, `.devdigest/runner/index.js`, workflow. Only the workflow is
        `editable: true`.
      - `workflow_override`: `Buffer.byteLength` > 64 KB → 422; when present it replaces the
        workflow contents only.
      - `preview`: catch `ConfigError` from `container.github()` → `github_token_missing`.
        `getRepoAccess` returning null or `can_push=false` → `repo_not_writable` ("Your GitHub
        token can't write to owner/name"). A different agent already installed for the repo
        (case-insensitive, same workspace) → `repo_has_other_agent` (AC-6). The runner file is
        returned with `contents: ''` plus size and sha256. Notices: the model notice, plus the
        workflow-scope notice from recommendation 3.
      - `exportPr`: same checks, then `commitFiles({branch: CI_BRANCH, base: access.default_branch, …})`,
        then `findOpenPr ?? openPullRequest({title: PR_TITLE, head: CI_BRANCH, base: default_branch, body})`.
        The PR body lists the setup steps: secret, branch protection, workflows permission. Any
        throw → `github_write_failed` carrying GitHub's message, with **no** installation write.
        Only after success, upsert the installation on `(agent_id, repo)`.
      - `exportZip`: the same file set, zipped with `fflate.zipSync`; no GitHub write; upsert the
        installation with `pr_url: null`.
      - `listInstallations(ws, agentId)`: compute `outdated` (agent version or `ci_fail_on` differs,
        or `workflow_version < WORKFLOW_TEMPLATE_VERSION`) and `last_run` (newest `ci_runs` row for
        the installation).
    - `export.routes.ts`: the 4 routes in the HTTP table, each with `schema: { params: IdParams, body: CiExportInput }`.
      Zip uses `reply.type('application/zip').header('Content-Disposition', …).send(Buffer.from(bytes))`.
      Never log the request token or file contents.
  - **Module:** server · **Type:** backend
  - **Skills to use:** onion-architecture, fastify-best-practices, drizzle-orm-patterns, zod, security, typescript-expert
  - **Owned paths:** `server/src/modules/ci/export.routes.ts`, `server/src/modules/ci/export.service.ts`, `server/src/modules/ci/slug.ts`, `server/src/modules/ci/manifest.ts`, `server/src/modules/ci/memory-export.ts`, `server/src/modules/ci/bundle.ts`, `server/src/modules/ci/workflow.ts`, `server/src/modules/ci/installations.repository.ts`, `server/package.json`, `server/pnpm-lock.yaml` (via `pnpm add` only)
  - **Depends-on:** T1
  - **Risk:** high (security-critical workflow; GitHub writes)
  - **Known gotchas:**
    - `container.github()` throws `ConfigError('GITHUB_TOKEN is not configured')` (`platform/container.ts:177`); map it to `github_token_missing`.
    - Static routes must be registered before param routes when paths collide (`server/INSIGHTS.md`, skills `import` vs `:id`, `modules/skills/routes.ts:60`).
    - Validation errors are 422 (`app.ts:130`).
    - `linkedSkills` returns every link, enabled or not (`modules/agents/repository.ts:192`); filter on `.skill.enabled` as `run-executor` does (`server/INSIGHTS.md` 2026-06-18).
    - The runner skill-slug rule is `^[a-z0-9][a-z0-9_-]*$` (`agent-runner/src/skills.ts`).
    - The bundle is ~1.6 MB of inline tree content in `commitFiles` (`octokit.ts:347-356`); surface GitHub's error and do not rewrite `commitFiles`.
    - Recommendation 1 (ESM bundle) applies.
    - `yaml` is not a declared server dependency; add it with pnpm, never by editing the lockfile.
  - **Acceptance (AC-4, AC-5, AC-6, AC-7, AC-9, AC-10, AC-11, AC-13, AC-16, AC-17, AC-18, AC-19, AC-20, AC-21–AC-32, AC-55 server side, AC-58, AC-59, AC-60 export side, AC-62):**
    - `cd server && pnpm typecheck && pnpm test && pnpm verify:l06` → green.
    - `cd agent-runner && pnpm install && pnpm build` first, so the bundle exists for the probes.
    - **Workflow golden probe** (tsx, scratchpad): call `generateWorkflow` twice with equal inputs
      and assert byte-identical output (AC-32). Parse the output with `yaml` and assert:
      - `Object.keys(on)` is `['pull_request']` (AC-21);
      - `permissions` deep-equals `{contents:'read','pull-requests':'write'}` (AC-22);
      - the job `if` string (AC-23);
      - every `uses:` matches `@[0-9a-f]{40}( #.*)?$` (AC-24);
      - checkout `ref` is `${{ github.event.pull_request.base.sha }}`, `persist-credentials` is
        false, and no step contains `head.sha`/`head_ref` (AC-25);
      - no `run:` contains `${{ github.event`, and `secrets.OPENROUTER_API_KEY` occurs exactly once
        while no other `secrets.` does (AC-26);
      - the guard notice (AC-27) and missing-secret message (AC-28) are present;
      - no `continue-on-error` (AC-29);
      - upload has `if: always()…`, `if-no-files-found: ignore`, `retention-days: 30` (AC-30);
      - concurrency is set and `timeout-minutes: 15` (AC-31);
      - `DEVDIGEST_POST_AS` matches each of the 3 options (AC-13).
    - **Slug/manifest probe:** names `"Sec Reviewer"`, `"Ünïcode ✓"`, `"../x"`, `"a/b"`, a
      duplicate pair → all match the regex, with suffixes `-2` (AC-10). The manifest
      YAML-parses and `AgentManifest.safeParse` succeeds with fields round-tripped (AC-9). An
      `openai` agent with model `gpt-4.1` gives `openai/gpt-4.1` plus a notice (AC-11).
    - **Route probe:** `buildApp({config, overrides:{github: new MockGitHubClient({...})}})` with
      `DATABASE_URL=…/devdigest_ci`, using a seeded agent.
      - preview → the file list is exactly manifest, skills, `.devdigest/memory.jsonl`,
        `.devdigest/runner/index.js` (empty contents, 64-hex sha256), workflow; only the workflow
        is editable (AC-7, AC-8 data, AC-62).
      - `repoAccess:null` → 400 `repo_not_writable` (AC-4).
      - Override with `{files:[…]}` or 70 KB `workflow_override` → 422 (AC-59).
      - export-ci → `mock.committed.length===1`, `branch==='devdigest/ci'`, `base==='main'`
        (AC-16). A second call reuses the open PR, and `select count(*) from ci_installations` stays 1 (AC-18).
      - `failOpenPr` → 502 and the installation is unchanged (AC-19).
      - zip → unzip with fflate; paths and bytes equal the PR file set and the mock has no new
        commit (AC-17).
      - Bundle path pointing to a missing file → 500 `runner_bundle_missing`, no commit (AC-20).
      - A second agent on the same repo → 409 (AC-6).
      - An agent id from another workspace → 404 (AC-60).
    - `grep -rn "secrets\.\|SecretsProvider" server/src/modules/ci` → no matches (AC-58: secrets
      are reached only through `container.github()`).

- **T4 — Server ingest (pull-based refresh) + CI-runs listing**
  - **Action:** fill `runs.routes.ts`; add the files below.
    - `refresh-lock.ts`: an in-process `Set<workspaceId>`; acquire or throw 409 `refresh_in_progress`;
      release in `finally` (AC-45).
    - `verify.ts` (pure), `verifyResult(run, installation, artifactJson)` → `{ok, artifact} | {ok:false, reason}`.
      Checks in order:
      1. JSON bytes ≤ 256 KB and parseable;
      2. `CiResultArtifact.safeParse`;
      3. `repo`/`head_sha` present, else reason "artifact predates verification fields — update CI config";
      4. run repo equals installation repo (case-insensitive);
      5. `event === 'pull_request'`;
      6. `path === WORKFLOW_PATH`;
      7. artifact repo equals installation repo;
      8. artifact `head_sha` equals run `head_sha`;
      9. when `pr_numbers` is non-empty, it includes the artifact `pr_number` (AC-36/37).
    - `ingest.service.ts` `refresh(ws, agentId?)`:
      - An agent id must belong to the workspace, else 404.
      - Load installations (all, or the agent's), each joined to its agent's workspace.
      - Per installation, inside try/catch: on error push `{installation_id, repo, message}` and
        continue (AC-43). Otherwise `listWorkflowRuns(repo, WORKFLOW_FILE, 20)` (AC-34), then for
        each run:
        - skip if not `completed` (AC-41) or if `conclusion` is `cancelled`/`skipped` (AC-39);
        - skip if `(repo, run id, attempt)` is already stored (cheap pre-check);
        - `downloadRunArtifact(…, ARTIFACT_NAME, 1 MB)`:
          - `too_large` → rejected (AC-37);
          - `missing`/`expired` with conclusion `failure`/`timed_out` → persist failed (AC-39);
          - `missing`/`expired` with `success` → skipped "artifact unavailable" (AC-40);
          - `ok` → unzip with `fflate.unzipSync` and take `devdigest-result.json` → `verifyResult`;
            rejected → report the reason, no rows (AC-37); accepted → persist (AC-38).
      - Return a `CiRefreshResult` with `synced_at`.
    - `runs.repository.ts`:
      - `persistAccepted` / `persistFailed` run in **one transaction**:
        1. insert `ci_runs … ON CONFLICT (repo, github_run_id, run_attempt) DO NOTHING RETURNING id`;
        2. no row returned → concurrent duplicate, return without inserting `agent_runs`;
        3. otherwise insert `agent_runs` (`source='ci'`, `status` `done`/`failed`, workspace =
           installation workspace, `agent_id`, `model`, `provider 'openrouter'`, `duration_ms`,
           `cost_usd`, `findings_count`, `blockers`, `ran_at` = run start, `error` for failed);
        4. update `ci_runs.agent_run_id`.
        Status: `blocked` if `gate_triggered`, else `no_findings` if count is 0, else `succeeded`;
        failed runs get `failed` (AC-38/39/42).
      - `listRuns(ws, query)`: `ci_runs` left join `agent_runs` + `agents` (name). Filters
        `agent_id` (via `agent_runs.agent_id`), `repo` (case-insensitive), and `status`, ANDed.
        Order by `ran_at desc`, `limit min(q.limit, 200)`. Map to `CiRun` with
        `duration_s = duration_ms/1000` (AC-47/48/57 data).
      - `listInstallationsForSync(ws, agentId?)`: its own read query, so there is no import of
        T3's repository.
    - `runs.routes.ts`: `GET /ci-runs` (querystring `CiRunsQuery`) and `POST /ci-runs/refresh`
      (body `CiRefreshInput`). There is **no** route that accepts an artifact body (AC-44).
  - **Module:** server · **Type:** backend
  - **Skills to use:** onion-architecture, fastify-best-practices, drizzle-orm-patterns, postgresql-table-design, zod, security, typescript-expert
  - **Owned paths:** `server/src/modules/ci/runs.routes.ts`, `server/src/modules/ci/ingest.service.ts`, `server/src/modules/ci/verify.ts`, `server/src/modules/ci/runs.repository.ts`, `server/src/modules/ci/refresh-lock.ts`
  - **Depends-on:** T1
  - **Risk:** high (untrusted artifact input; idempotency)
  - **Known gotchas:**
    - `agent_runs.workspace_id` is NOT NULL and `pr_id` stays null (`db/schema/runs.ts:10-14`).
      Rows with null `pr_id` stay out of the PR feed queries (`modules/reviews/repository/run.repo.ts:18-48`),
      which is the intended "not in PR feed" behaviour.
    - `cost_usd` null must stay null, not 0 (`db/schema/runs.ts:21-23`).
    - The ZodError `instanceof` check can fail across zod copies; use `safeParse`, never a throwing
      parse, on artifacts (`app.ts:147-152`).
    - GitHub reports `head_sha` of a `pull_request` run as the PR head commit (spec Open Question).
      Confirm it on the manual E2E. If the check fails there, use the documented fallback (associated
      PR head SHA) in `verify.ts` only.
    - Feature A may add `agent_runs` columns. Insert only named columns so the rebase is a no-op.
  - **Acceptance (AC-34–AC-45, AC-47/48/57 data, AC-60 ingest side):**
    - `cd server && pnpm typecheck && pnpm test && pnpm verify:l06` → green.
    - **Ingest probe** (tsx, scratchpad, `DATABASE_URL=…/devdigest_ci`, `buildApp` with a
      `MockGitHubClient`): seed one installation row by SQL. Mock runs:
      - (a) success with a valid artifact (gate true) → 1 `ci_runs` `blocked` + 1 `agent_runs`
        `source='ci'`, `status='done'` (AC-38);
      - (b) `in_progress` → none (AC-41);
      - (c) `cancelled` → none (AC-39);
      - (d) `failure`, no artifact → `failed` rows with the exact error text (AC-39);
      - (e) `success`, expired artifact → `skipped` (AC-40);
      - (f–k) one rejected case each: wrong run repo, event `push`, wrong path, artifact repo
        mismatch, `head_sha` mismatch, PR number not listed, plus a 2 MB zip and invalid JSON →
        `rejected` with zero rows (AC-36/37).
      - The mock records `listRunCalls` with `limit === 20` (AC-34).
      - `failRepos` on a second installation → its error in `errors[]` while the first still
        ingests (AC-43).
      - `Promise.all([refresh, refresh])` → one 200 + one 409, and re-running refresh adds 0 rows
        (AC-42/45).
      - Raw SQL: inserting a duplicate `(repo, github_run_id, run_attempt)` fails on the unique
        index (AC-42).
      - `GET /ci-runs?status=blocked&repo=OWNER/NAME` returns only matching rows, `limit=500` → 422
        (AC-48).
    - `grep -rn "app.post" server/src/modules/ci/runs.routes.ts` → only `/ci-runs/refresh`, whose
      body schema is `CiRefreshInput` (AC-44).

- **T5 — Client: Export wizard, CI tab, CI Runs page, nav, hooks**
  - **Action** (suggested internal order: hooks → shared components → CI Runs → CI tab → wizard):
    - `lib/hooks/ci.ts` (+ append to the barrel `lib/hooks/index.ts`), using type-only imports from
      `@devdigest/shared`:
      - `ciKeys`;
      - `useCiInstallations(agentId)`;
      - `useCiRuns(query)`;
      - `useCiRefresh()` — mutation; invalidates runs and installations; a 409 is treated as a no-op;
      - `useCiPreview()`;
      - `useCiExport()`;
      - `downloadCiZip(agentId, input)` — `fetch(\`${API_BASE}/agents/${id}/export-ci/zip\`)` →
        blob → object-URL anchor; `lib/api.ts` is not edited.
    - `components/ci/`:
      - `CiStatusBadge` — Passed / No findings / Blocked / Failed as text plus colour;
      - `CiFindingsCell` — reuses `FindingsCountChips`; renders "—" when all counts are zero;
      - `SafeGithubLink` — renders an `<a>` only when the URL starts with `https://github.com/`,
        otherwise plain text (AC-61);
      - `index.ts`.
    - `app/ci-runs/page.tsx` + `_components/CiRunsView/…`:
      - header "CI Runs" + subtitle, a **Refresh** button (busy/disabled while pending), and
        "Last synced <relative time>"; the toast reads "N new, N rejected" (AC-50);
      - refresh on mount (AC-34);
      - agent / repo / status filter dropdowns, ANDed, synced to URL search params, deep link
        `?agent_id=` (AC-48, AC-57);
      - table columns per AC-47: PR link via `githubPrUrl` + 7-char SHA; cost through
        `formatCost`; Job link via `SafeGithubLink`; a deleted agent shows "deleted agent";
      - empty state with copy + CTA → `/agents` (AC-49);
      - per-installation errors as a non-blocking warning banner (AC-43).
    - `vendor/ui/nav.ts`: one item
      `{ key: "ci-runs", label: "CI Runs", icon: "Workflow", href: "/ci-runs" }` in SKILLS LAB.
      The active key mapping already exists (AC-46).
    - Agent editor:
      - add `{ key: "ci", labelKey: "editor.tabs.ci", icon: "Workflow" }` to `TABS`;
      - add `"ci"` to `VALID_TABS`;
      - add `{tab === "ci" && <CiTab agent={agent} />}` in `AgentEditor.tsx` (AC-51).
    - `CiTab/`:
      - refresh for this agent on mount;
      - empty state "Not in CI yet…" + **Add to CI** (AC-52);
      - otherwise "CI deployment" + "Active in N repos" badge, plus one row per installation: repo,
        "GitHub Actions" badge, workflow v / agent v, PR link or "zip", last-run status + relative
        time, and an **Outdated** badge + hint "Update CI config to apply" (AC-53/54);
      - per-row **Update CI config** opens the wizard prefilled with repo/triggers/post_as (AC-55);
      - **Add repository**;
      - a 4-option segmented control Never / Critical / Warning+ / Any (`role="radiogroup"`) that
        saves through `useUpdateAgent` with `ci_fail_on` (AC-56);
      - the 10 latest runs (`useCiRuns({agent_id, limit:10})`) + a link to `/ci-runs?agent_id=…` (AC-57).
    - `CiTab/ExportWizard/` uses vendored `Modal` + `ExportWizardSteps`, title "Export to CI",
      subtitle "Run {agentName} automatically on pull requests" (AC-1).
      - **Target:** 4 cards; only `gha` is selectable, the other three get
        `aria-disabled="true"`, a "coming soon" label and no handler (AC-2). Repo input with a
        datalist from `useRepos()` full names; **Continue** is disabled until the AC-3 regex matches.
        Continue calls preview: `repo_not_writable` → inline error (AC-4); `github_token_missing`
        → inline error with a link to Settings › API Keys (AC-5); `repo_has_other_agent` → inline
        message (AC-6).
      - **Preview:** a "FILES TO CREATE" tree + a pane. Only the workflow is an editable textarea;
        the rest are read-only `<pre>`. The runner shows size + SHA-256 only. Notices are rendered
        (AC-7/8/11/62).
      - **Configure:** `opened`/`synchronize` chips are locked on, `reopened` toggles (default off)
        (AC-12). Post-as radios, default GitHub review "recommended" (AC-13). Shows the current Fail
        CI on + the hint text (AC-14). A Configure change while the workflow has been hand-edited
        re-requests the preview and shows "manual edits were replaced" (AC-15).
      - **Install:** "Open a PR with these files" → `useCiExport`; success shows the PR URL through
        `SafeGithubLink`; failure shows GitHub's message + **Retry** (AC-16/19). "Download as zip"
        → `downloadCiZip` (AC-17).
      - The modal traps focus, closes on Esc and is keyboard-operable (Non-functional).
    - `messages/en/ci.json`: replace and extend keys for every new string. The spec copy is used
      verbatim; no hardcoded UI strings.
  - **Module:** client · **Type:** ui
  - **Skills to use:** next-best-practices, frontend-architecture, react-best-practices, typescript-expert, security
  - **Owned paths:** `client/src/lib/hooks/ci.ts`, `client/src/lib/hooks/index.ts` (append-only), `client/messages/en/ci.json`, `client/src/vendor/ui/nav.ts` (one item), `client/src/app/ci-runs/**`, `client/src/components/ci/**`, `client/src/app/agents/[id]/_components/AgentEditor/_components/CiTab/**`, `client/src/app/agents/[id]/_components/AgentEditor/constants.ts`, `client/src/app/agents/[id]/page.tsx`, `client/src/app/agents/[id]/_components/AgentEditor/AgentEditor.tsx`
  - **Depends-on:** T1 (contracts + the HTTP table above; T5 needs no running T3/T4 to type-check)
  - **Risk:** medium (largest task, UI only)
  - **Known gotchas:**
    - `TABS` and `VALID_TABS` must change together (`client/INSIGHTS.md` 2026-06-18;
      `AgentEditor/constants.ts:11`, `agents/[id]/page.tsx:15`).
    - A **runtime** import from `@devdigest/shared` passes typecheck/test but breaks `next build`;
      use type-only imports and keep regexes and literals local (`client/INSIGHTS.md` 2026-11-28).
    - Missing cost is "—" and 0 is "$0.00"; use `formatCost`, never `toFixed` (`client/src/lib/cost.ts`, INSIGHTS 2026-11-29).
    - Build severity UI from the 3 contract levels; reuse `FindingsCountChips` (`components/FindingsCountChips/FindingsCountChips.tsx:11-17`).
    - `ConfigTab` keeps local `ciFailOn` state re-synced from `agent.ci_fail_on`
      (`ConfigTab.tsx:24,36`); invalidating the agent query after the CI-tab save keeps both tabs in step.
    - Verify icon names in `vendor/ui/icons.tsx` (`Workflow`, `RefreshCw`, `GitBranch`, `Copy` exist).
    - The vendored `Textarea`/`FormField` have no label association (INSIGHTS 2026-11-28); add `aria-label`.
  - **Acceptance (AC-1–AC-8, AC-11–AC-17 UI, AC-19 UI, AC-43 UI, AC-45 UI, AC-46–AC-57, AC-61, AC-62 UI):**
    - `cd client && pnpm typecheck && pnpm test && pnpm build` → green (the build catches the
      runtime-import trap; `AgentEditor.test.tsx` stays green).
    - `grep -rn "from \"@devdigest/shared\"" client/src/lib/hooks/ci.ts client/src/components/ci client/src/app/ci-runs "client/src/app/agents/[id]/_components/AgentEditor/_components/CiTab" | grep -v "import type"` → no output.
    - Manual check on web 3203 / API 3202 with the mock-free dev server:
      - `/agents/<id>?tab=ci` renders the CI tab;
      - the sidebar "CI Runs" item is highlighted on `/ci-runs`;
      - the empty states show the exact AC-49/AC-52 copy;
      - the wizard shows 4 steps; the disabled targets carry `aria-disabled`; Continue toggles on
        the regex; Esc closes.
    - `grep -n "dangerouslySetInnerHTML" -r client/src/components/ci client/src/app/ci-runs "client/src/app/agents/[id]/_components/AgentEditor/_components/CiTab"` → no output (AC-61).

## Visual fidelity
| Screen state | Design source (`docs/designs/l07/`) | Deviations required by the spec |
|---|---|---|
| Wizard frame (Modal 720, title/subtitle, step bar, Back/Continue/Install footer) | `screen_export.jsx` `ExportWizard` (l.46-111) | Install button is disabled until a method is chosen |
| Step 1 Target (2×2 target cards, "recommended" badge) + repo field | `screen_export.jsx` step 1 (l.54-63); repo label in `ci.json` `exportWizard.repoLabel` | 3 targets disabled with "coming soon" (AC-2); inline errors AC-4/5/6 |
| Step 2 Preview (260 px file tree "FILES TO CREATE" + code pane + "editable" badge) | `screen_export.jsx` step 2 (l.64-72), `FileTreeRow` (l.37) | Badge only on the workflow; runner pane shows size + SHA-256; `memory.jsonl` listed; notices above the pane |
| Step 3 Configure (trigger chips, Post-results radios, info hint) | `screen_export.jsx` step 3 (l.73-85) | `reopened` toggles; the "Block merge… GitHub App" text is replaced by the AC-14 hint; AC-15 notice |
| Step 4 Install (PR card "recommended", zip card) | `screen_export.jsx` step 4 (l.86-99) | Zip card labelled "Download as zip"; PR URL link + error/Retry state |
| CI Runs list (header, Refresh, filter chips, 9-column grid) | `screen_cizruns.jsx` `ScreenCIRuns` (l.18-53), `CIFindingsCell` (l.9) | "auto-refresh on" → "Last synced …"; no date and source chips; Job link instead of "Trace"; PR shows repo + SHA |
| CI Runs empty state | `screen_cizruns.jsx` (l.19-20) | CTA navigates to `/agents` |
| Agent CI tab — empty | `screen_agents.jsx` `CITab` (l.133-134) | none |
| Agent CI tab — deployed (header + badge, Fail CI on segmented, repo rows, "Add repository") | `screen_agents.jsx` `CITab` (l.135-159) | 4 Fail-on options; per-row Update + Outdated badge; workflow/agent version and PR link per row; recent runs list below |
| Sidebar item | `docs/designs/l07/kit2.jsx` / `AppFrame active: "ci-runs"` | Placed in SKILLS LAB |

## Testing strategy
- Per the orchestrator, no new test files are added. The spec's "observable" tests are replaced by
  (a) the existing suites staying green, (b) typecheck/build, (c) throwaway tsx probes kept outside
  the repo, as listed in each task's Acceptance, and (d) the manual E2E below.
- Commands:
  - `cd agent-runner && pnpm typecheck && pnpm test && pnpm build`
  - `cd server && pnpm typecheck && pnpm test && pnpm verify:l06`
  - `cd client && pnpm typecheck && pnpm test && pnpm build`
  - `diff server/src/vendor/shared/contracts/eval-ci.ts client/src/vendor/shared/contracts/eval-ci.ts` and `diff server/src/vendor/shared/adapters.ts client/src/vendor/shared/adapters.ts` → no output
  - `cd server && npm run depcruise` is **skipped**: the script does not exist in `server/package.json`.
  - The spec's `pnpm vitest run test/ci` and the ingest `*.it.test.ts` do not apply, because no
    such files are created (see spec issue 3).

## Risks & mitigations
- T5 is large → suggested internal order; T5 depends only on T1, so it starts as early as possible.
- Feature A conflicts (`modules/index.ts`, `nav.ts`, `adapters.ts`, `octokit.ts`, `mocks.ts`,
  barrels, migration) → B appends only. At rebase: delete B's `0016_*` migration and its snapshot
  and journal entry, run `pnpm db:generate`, drop and recreate `devdigest_ci`, then re-run every
  verification command.
- ESM runner bundle in a CommonJS-typed target repo → recommendation 1. The manual E2E repo must
  not declare `"type":"commonjs"`.
- PAT without `workflow` scope → Preview notice + GitHub's reason on Install (AC-19).
- Large inline blob in `createTree` rejected by GitHub → surfaced via AC-19. If it happens in the
  E2E, a follow-up appends a blob-based commit method (no change to the existing one).
- `head_sha` semantics for `pull_request` runs → confirmed in E2E; fallback documented in T4.
- An in-process refresh lock is not cluster-safe → acceptable (local-first, single process); the
  DB unique index is the hard guarantee.

## Manual end-to-end check (orchestrator, after T1–T5; not an implementer task)
1. Runtime: `docker exec devdigest-postgres createdb -U devdigest devdigest_ci` (once).
2. Start the server:
   `cd server && export DATABASE_URL=postgres://devdigest:devdigest@localhost:5432/devdigest_ci API_PORT=3202 WEB_PORT=3203 && pnpm db:migrate && pnpm db:seed && pnpm dev`.
3. Start the web app: `cd client && NEXT_PUBLIC_API_BASE=http://localhost:3202 pnpm exec next dev -p 3203`.
4. Build the bundle: `cd agent-runner && pnpm install && pnpm build`.
5. In Settings, set a GitHub token with repo + workflow write. Pick a test repo **chosen by the user**.
6. On the agent, set Fail CI on = Critical. Open the CI tab → Add to CI → enter the repo → Preview
   (check the 5 files, the runner SHA) → Configure → Install "Open a PR". Expect the PR link; the
   install PR's own check is green with the notice "not installed on the base branch yet" (AC-27).
7. Merge the PR. Add the repo secret `OPENROUTER_API_KEY`.
8. Open a test PR with an obvious critical issue (for example a hardcoded secret). Expect a review
   posted on the PR and a **red** check (AC-29).
9. In the studio, open CI Runs → **Refresh**. Expect one row: `Blocked`, the repo, `#PR`, the short
   SHA, the agent, findings counts, cost and a Job link. Expect the CI tab's last run to match, and
   the toast to read "1 new, 0 rejected". Refresh again → "0 new" (AC-42).
10. Optional: a run with the secret removed → check red with the AC-28 message; after Refresh, a
    `Failed` row.

## Red-flags check
- [x] Every spec `AC-N` maps to a task (matrix below); no requirement is restated or re-questioned
- [x] No specification was authored or edited
- [x] Execution mode is recorded and the plan is shaped for it (T1 → 4 parallel tasks, ≤ 5 total)
- [x] Dependencies form a DAG (T1 → T2, T3, T4, T5)
- [x] Concurrent tasks have non-overlapping Owned paths. The stubs `export.routes.ts` /
      `runs.routes.ts` move from T1 to T3/T4 sequentially.
- [x] Every Acceptance is a command, a probe assertion, or an observable manual step
- [x] Shared contract edits are additive and called out; `adapters.ts` (both copies) is append-only

### AC traceability
| AC | Task(s) |
|---|---|
| AC-1–3, AC-8, AC-12, AC-14, AC-15 | T5 |
| AC-4, AC-5, AC-6, AC-7, AC-11, AC-13, AC-16, AC-17, AC-19 | T3 (server) + T5 (UI) |
| AC-9, AC-10, AC-18, AC-20, AC-21–AC-32, AC-58, AC-59 | T3 (+ T1 schemas for AC-9/AC-59) |
| AC-33 | T1 (schema) + T2 |
| AC-34–AC-42, AC-44 | T4 (+ T1 unique index for AC-42) |
| AC-43, AC-45 | T4 + T5 |
| AC-46–AC-53, AC-56, AC-57, AC-61 | T5 (+ T4 list data for AC-47/48/57) |
| AC-54, AC-55 | T3 (outdated flag, reuse path) + T5 |
| AC-60 | T3 + T4 |
| AC-62 | T3 + T5 (read-only display) |
