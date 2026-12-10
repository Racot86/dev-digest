# Insights — server

Non-obvious findings and gotchas for this package, so the next session does not
relearn them. Append-only — entries are captured by the `engineering-insights`
skill (`.claude/skills/engineering-insights/SKILL.md`).

## What Works

- **2026-11-28** — Grounding LLM evidence by code instead of trusting it: compare the snippet to the real file line by line with whitespace squashed (`locateSnippet`). It rejects invented text, tolerates re-indentation, and returns the true line range for free, so the model is never asked for line numbers. On `Racot86/dev-digest` with `deepseek/deepseek-v4-flash`: 12 files in, 17 candidates out, 17 grounded, one call, ~66 s. Evidence: `server/src/modules/conventions/helpers.ts:130`.

## What Doesn't Work

- **2026-11-28** — Do not trigger `POST /pulls/:id/review` for a PR whose detail was never loaded: the diff loader falls back from `git diff` to the persisted `pr_files` patches, and those are only written by `GET /pulls/:id`. With neither available the diff is empty and the run does NOT fail — the model "approves" an empty diff with score 100 (observed: 2991 tokens in, 0 findings, "The diff is empty"). The UI never hits this because you open the PR first; scripts and tests must call `GET /pulls/:id` before running a review. Evidence: `server/src/modules/reviews/diff-loader.ts:29`, `server/src/modules/reviews/run-executor.ts:105`.

- **2026-11-28** — Looking for repo config files (`tsconfig.json`, eslint, `package.json`) only at the repo root finds nothing in a multi-package repo like this one — they live in `server/`, `client/`. Derive the folders from the top-level segment of the sampled paths. Evidence: `server/src/modules/conventions/helpers.ts:47`.
- **2026-11-28** — The `conventions.accepted` boolean cannot express "rejected": after a Re-scan a turned-down rule is indistinguishable from an undecided one and comes back. A `status` column (`pending | accepted | rejected`, migration 0012) carries the decision; `accepted` is kept in step for older readers. Evidence: `server/src/db/schema/knowledge.ts:45`.

## Codebase Patterns

- **2026-12-08** — Eval executor gets the frozen snapshots in memory from `EvalService.startRun` (captured inside the `createRunWithSnapshot` build callback) because `EvalRepository.getRunDetail` strips `input.diff`; compare therefore hashes cases with `diff: ''` (inputs are immutable, so expectation + files + meta is enough). A run interrupted by a restart is failed by the `onReady` sweep, never resumed. Evidence: `server/src/modules/eval/service.ts` (`startRun`, `side`), `server/src/modules/eval/repository.ts:631`.

- **2026-06-18** — `POST /skills/import` must be registered BEFORE `GET /skills/:id` in Fastify routes, otherwise Fastify matches the literal segment `import` as a UUID param and returns 422. Fixed by registering the static path first. Evidence: `server/src/modules/skills/routes.ts:60`.
- **2026-06-18** — Skills wiring in reviews: `run-executor.ts` fetches `agentsRepo.linkedSkills(agent.id)`, filters to `.skill.enabled`, and passes the bodies as `{ skills: skillBodies }` to `reviewPullRequest()`. `assemblePrompt` in reviewer-core renders `## Skills / rules` automatically when the array is non-empty — no reviewer-core changes needed. Evidence: `server/src/modules/reviews/run-executor.ts`.

- **2026-06-14** — Shared contracts (`@devdigest/shared`) are vendored as TWO hand-maintained copies — `server/src/vendor/shared/` and `client/src/vendor/shared/` — resolved by tsconfig path alias, NOT auto-synced. Adding a field means editing both in lock-step; the only diffs between copies are comments. Evidence: `server/src/vendor/shared/contracts/trace.ts`, `platform.ts`.
- **2026-06-14** — PR-list per-PR aggregates (score, cost) are computed ON READ in `GET /repos/:id/pulls` via one `inArray` query + JS grouping, never denormalized onto `pull_requests`. "Latest review batch" cost has no batch id in the schema — approximated by summing `agent_runs.cost_usd` within a 120s window of the PR's newest priced run. Evidence: `server/src/modules/pulls/routes.ts`.
- **2026-06-14** — `completeAgentRun`'s `values` shape is declared in TWO places that must match: the repo fn (`repository/run.repo.ts`) AND the interface wrapper (`repository.ts:151`). Adding a field (e.g. `costUsd`) needs both or typecheck fails.
- **2026-06-17** — PR-list `GET /repos/:id/pulls` returns the latest batch's FINDINGS as full `Finding[]` records (not counts) under `PrMeta.findings`, mapped via `reviews/helpers.ts#findingRowToDto`; the client derives severity chips AND renders a hover popover from that one array (no second fetch, perfect chip↔popover consistency). The "latest review batch" here is a SEPARATE window from the cost block: cost windows over `agent_runs.ranAt`, findings windows over `reviews.createdAt` (both 120s). A pre-existing `rollupSeverities` helper in `modules/pulls/status.ts` (lowercase keys) was built for a counts-only variant — currently unused by the route. Evidence: `server/src/modules/pulls/routes.ts`.

- **2026-11-29** — PR-list values (score, findings, cost) are computed on read in `GET /repos/:id/pulls` with `IN` queries and JS grouping; nothing is denormalised onto `pull_requests`. The grouping rules are pure functions so they can be unit-tested without Postgres: FINDINGS = latest review of each agent, COST = sum of all `done`, priced runs. Evidence: `server/src/modules/pulls/aggregates.ts`, `server/src/modules/pulls/routes.ts:119`, `server/test/pulls-aggregates.test.ts`.
- **2026-11-29** — The shape of `completeAgentRun`'s values is declared twice — in `repository/run.repo.ts` and in the wrapper interface in `repository.ts` — and both must gain a new field (here `costUsd`) or typecheck fails. Evidence: `server/src/modules/reviews/repository/run.repo.ts:151`, `server/src/modules/reviews/repository.ts:159`.

- **2026-12-05** — The repo-intel facade's two blast paths disagreed: the ripgrep path skips references from the symbol's declaring file, the persistent path (`tryPersistentBlast`) did not, and it capped callers GLOBALLY (`slice(0, MAX_CALLERS_PER_SYMBOL)`), so one chatty symbol could starve the others. Both are now per-symbol and self-file-free, with `factsByFile` built from the kept callers; `blast/map.ts` repeats both rules so the contract holds whatever the source. Evidence: `server/src/modules/repo-intel/service.ts:343`, `server/src/modules/blast/map.ts:19`, `server/test/repo-intel-blast-persistent.test.ts`.
- **2026-12-05** — A `partial` index is reported by `getBlastRadius` as `degraded: false` (the persistent path accepts `full` and `partial`), so a route that wants to show an "index incomplete" badge must also read `getIndexState` and merge. Evidence: `server/src/modules/repo-intel/service.ts:319`, `server/src/modules/blast/routes.ts`.
- **2026-12-05** — Correction/extension of the two blast entries above: `getResolvedCallers` now returns `declFile`, the facade carries it as `BlastCallerRow.viaFile`, and grouping, self-file exclusion and the per-symbol cap are per (name, declaring file) — so two changed files declaring `foo` no longer share one bucket (the name-level wording above is superseded). The persistent path also sorts rank desc / file / line BEFORE dedup and cap, otherwise which callers survive depended on Postgres row order. `repo_too_large` is a valid degraded reason but the indexer never stamps it (an oversized repo ends `partial`). Evidence: `server/src/modules/repo-intel/service.ts:409`, `server/src/modules/repo-intel/repository.ts:503`, `server/src/modules/blast/map.ts`.
- **2026-12-05** — Features reach repo-intel limits through `container.repoIntel.getBlastLimits()`, not by importing `repo-intel/constants.ts` (a runtime cross-module import the onion gate flags). Any test fake of `RepoIntel` must provide it. Evidence: `server/src/modules/blast/service.ts`, `server/test/blast-route.test.ts:31`.
- **2026-12-10** — Project-context index cache (`ContextService`) caches only the discovery result per `workspaceId:repoId`; the repo is resolved through `getById(workspaceId, …)` BEFORE the cache lookup (tenancy), and `used_by_agents` is recomputed on every list so attaching a doc shows without a reindex. Discovery only indexes `.md` under roots (`specs/docs/insights`, any depth, env `PROJECT_CONTEXT_ROOTS`) or `INSIGHTS.md`. Evidence: `server/src/modules/project-context/context.service.ts:44`.

- **2026-12-08** — Hermetic route tests for the eval module cannot inject a repository (`createEvalRoutes` only takes `reviewFn` and does `new EvalRepository(container.db)`), so `server/test/eval-routes.test.ts` swaps the repository module with `vi.mock` for an in-memory twin built by `buildFakeEvalRepository(realErrorClasses)`. The real `DuplicateCaseError` / `ActiveRunExistsError` classes must be passed in: the service uses `instanceof`, and importing them inside the mock factory from the helper would be circular. Evidence: `server/test/eval-routes.test.ts:36`, `server/test/helpers/eval-fakes.ts` (`buildFakeEvalRepository`).
- **2026-12-08** — Eval AC-4 (upgrade) is tested without a second container: create `upgrade_test` inside the same testcontainer, copy `src/db/migrations` to a temp dir with `meta/_journal.json` cut to `idx <= 14`, migrate that, insert a raw legacy `eval_cases` row, then `runMigrations()` the full folder; drizzle applies only the missing 0015. Evidence: `server/test/eval.it.test.ts` (AC-4 test), `server/src/db/migrate.ts:20`.

## Tool & Library Notes

- **2026-11-28** — Keys in `server/.env` are read only at process start: after editing the file, `GET /settings/secrets-status` keeps reporting `false` until the API is restarted. Keys saved through Settings → API Keys go to `~/.devdigest/secrets.json`, take effect immediately and override env. Evidence: `server/src/adapters/secrets/local.ts:38`, `server/src/platform/config.ts:101`.

- **2026-06-14** — New DB columns: edit `db/schema/*.ts`, then `npm run db:generate` (drizzle-kit) auto-generates `00NN_*.sql` (e.g. `0010_solid_baron_zemo.sql` = `ALTER TABLE … ADD COLUMN`). Never hand-write migration SQL; apply with `npm run db:migrate`.

- **2026-11-28** — The `conventions` feature model defaults to `openai` / `gpt-5.4`. With only an OpenRouter key configured, extraction fails until a model is picked in Settings → Feature Models (or `PUT /settings` with `feature_models.conventions`). Evidence: `server/src/vendor/shared/contracts/platform.ts:74`.
- **2026-11-28** — Text that comes back from the model or out of a cloned repo and is then pasted into another prompt needs code-side bounds: a sampled file containing `</file>` closes its own block, and a snippet containing ``` closes its fence inside a skill body. Neutralise the delimiter and fence with more backticks than the snippet holds. Evidence: `server/src/modules/conventions/helpers.ts:100`.

- **2026-12-06** — `pnpm test -- <name>` does not filter (script is plain `vitest run`, `package.json:12`); run `pnpm vitest run test/<file>` instead. Hermetic route tests that need the DB-backed repository can pass a table-keyed fake `db` (`from(t.pullRequests)` decides the rows, chain methods return a thenable) plus the `BriefServiceDeps` seams, with no module mocks. Evidence: `server/test/brief-route.test.ts:31`.
- **2026-12-06** — The global rate limiter is skipped under `NODE_ENV=test` (`src/app.ts:109`), so per-route `config.rateLimit` does nothing in `buildApp` tests; a hermetic test must `register(rateLimit, { global: false })` itself, and its error handler must map `statusCode` 429 (a plain Fastify error, not `AppError`). Evidence: `server/test/brief-route.test.ts:124`.

## Recurring Errors & Fixes

- **2026-06-14** — Adding a required field to a Zod contract (`RunStats.cost_usd`) breaks the inline fixture in `server/test/contracts.test.ts` (RunTrace parse). Update the `stats: {…}` fixture in the same change. Evidence: `server/test/contracts.test.ts:160`.

- **2026-11-29** — Every API route answering 500 with "Failed query: select … from \"users\"" right after start means Postgres is not reachable (cause `ECONNREFUSED`), not a schema problem: Docker Desktop was not running, so the `devdigest-postgres` container was down. Start Docker; the container comes back and the API recovers without a restart. Evidence: `server/src/modules/_shared/context.ts`, `docker-compose.yml`.

- **2026-12-06** — After editing server files, `pnpm dev` (`tsx watch`) can log `listen EADDRINUSE 127.0.0.1:3001` and the API keeps answering with the OLD code: graceful shutdown waits for in-flight requests and open SSE streams (`app.close()` in `server/src/server.ts:13-26`), so the new process starts before the old one has released the port, and tsx does not retry. Symptom: a fix "doesn't work" live while tests pass. Check the dev log for `EADDRINUSE`; fix by stopping `tsx watch`, killing the process still listening on :3001 (`lsof -nP -iTCP:3001 -sTCP:LISTEN`) and starting `pnpm dev` again.

- **2026-12-06** — Brief module quirks found while writing tests. (1) A literal U+2028/U+2029 inside a regex written through a shell heredoc breaks the TS parse; use `\u2028` escapes (`server/src/modules/brief/prompt.ts:59`). (2) `facts.ts` tells a missing spec from a path-guard refusal by matching `(ENOENT)` in the `ValidationError` text, so a reworded guard message silently turns `not_found` into `blocked`; `brief-facts.test.ts` pins both outcomes. Evidence: `server/src/modules/brief/facts.ts:27`. (3) Making `Risk.file_refs` `.min(1)` broke any fixture with an empty array, so a contract tightening needs a grep over `server/test/contracts.test.ts:122`-style fixtures.
- **2026-12-06** — `buildBriefInput`'s trim loops call `render()` for every popped caller/file, so cost is ~quadratic: 600 symbols x 10 callers took ~8.5 s, 100x5 took 65 ms (measured). Real inputs are capped at 20 callers per symbol but not by symbol count, so a PR with thousands of changed symbols can stall a generate request. Not fixed; the matching test is `it.skip` in `server/test/brief-prompt.test.ts`. Evidence: `server/src/modules/brief/prompt.ts:208`.

## Session Notes

### 2026-11-28 — first reviewer runs on demo PR #4 (L01 homework)
- General Reviewer (deepseek-v4-flash, single pass): 3680 tokens in / 3080 out, ~29 s, repo map 1489 tokens, grounding 4/4.
- Appending project rules to the system prompt changed what was reported (exfiltration and missing-test findings appeared, timeout + status merged) but also inflated severity: three CRITICALs, every confidence 1.0, score 0.

### 2026-06-18
- Built Skills feature (L02) end-to-end: server module (`modules/skills/` — routes/service/repository/helpers), schema migration 0011 (`message` column on `skill_versions`), `SkillVersion`/`SkillStats`/`SkillImportPreview` contracts (lock-step in both vendor copies), `fflate` for ZIP preview, skills wiring in `run-executor.ts`, seed catalog (8 skills + Test Quality Reviewer agent).
- Decision: `POST /skills/import` registered before `/:id` route to prevent Fastify matching "import" as a UUID param.

### 2026-06-14
- Re-introduced per-run cost (USD) end-to-end (lesson reversing the earlier removal in `d45ab0d`/`58c6ac7`): `cost_usd` column on `agent_runs` (migration 0010), captured in `run-executor` (was discarding `outcome.costUsd`), surfaced in `RunSummary`/`RunStats`/`PrMeta`.
- Decision: PR-list COST = sum of the latest review batch via a 120s window heuristic (no batch id in schema). Cost persisted (accurate `outcome.costUsd`), not recomputed; historical runs → null → "—".

### 2026-11-28 — Conventions Extractor + API Contract Reviewer (L02 homework)
- Merged `upstream/lesson-2-lab/skills` (Skills in the product) into the fork; added module `modules/conventions` (sample by code → one structured call → ground by code → accept/reject/edit → skill `type=convention`, `source=extracted`).
- Experiment on demo PR #5 (6 planted breaking changes), `deepseek-v4-flash`: General Reviewer without skills → 2 findings (one lumped CRITICAL); with the four API skills → 7 findings, each change separately (+1680 input tokens). API Contract Reviewer without skills already found 6/6; with skills it added the semver finding and deprecation-style fixes, but its DELETE-route finding was dropped by grounding.
- pr-self-review found no criticals; fixed prompt/fence breakout, unbounded model text, 500 on model failure.

### 2026-11-29 — run cost and PR-list findings (L01 lab, after mentor review)
- Merged the lab branch `upstream/lesson-1-lab/run-cost` (migration `0010`, `agent_runs.cost_usd`, cost on `RunSummary` / `RunStats` / `PrMeta`).
- Changed the list aggregates from the lab's 120-second "latest batch" window to explicit rules asked for in review: COST = all successful runs, FINDINGS = latest run of each agent.
- Runs made before the column existed have `cost_usd = null` and show "—"; a fresh General Reviewer run on demo PR #4 stored $0.00062.

## Open Questions

- **2026-06-14** — PR-list "latest review batch" uses a 120s `ranAt` window as a proxy for a review session. If a real review-session / batch id is ever added to the schema, swap the window for exact grouping in `pulls/routes.ts`.

- **2026-11-28** — Two concurrent `POST /repos/:id/conventions/extract` runs for one repo can leave duplicate pending rows (the decided set is read outside the transaction). A per-repo advisory lock would close it; not done.
- **2026-11-28** — `modules/conventions/service.ts` imports `settings/feature-models` and `skills/helpers` directly (cross-module edges). Should feature-model resolution and the skill DTO mapper be exposed through the container?
- **2026-12-06** — Supersedes the "quadratic trim, not fixed" entry above: `buildBriefInput` now finds how many callers/files to drop with a binary search (`fewestRemovals`), so one render per probe instead of per pop; the 3000 symbols x 20 callers test is un-skipped and runs under 2 s. Evidence: `server/src/modules/brief/prompt.ts` (`fewestRemovals`), `server/test/brief-prompt.test.ts`.

### 2026-12-10 — Project Context: how documents reach the prompt, and why (HW5 mentor remark)
- **Discovery reads no bodies.** Only `.md` under the configured roots (`specs/`, `docs/`, `insights/` at any depth, plus `INSIGHTS.md`; override with env `PROJECT_CONTEXT_ROOTS`), pruning dot-dirs, `node_modules`, `dist`, `build`, `coverage`. Tokens are `bytes / 4`, so the list stays fast on big repos; roots keep README/changelog noise out. Evidence: `server/src/modules/project-context/discovery.ts`, `constants.ts` (`DEFAULT_CONTEXT_ROOTS`).
- **The index is cached, reindex is explicit.** `ContextService` owns the per-workspace index; `POST /repos/:id/project-context/reindex` rebuilds it after a clone resync. Evidence: `server/src/modules/project-context/routes.ts:53`.
- **No edit-in-place.** The clone mirrors the remote, so the next resync would silently overwrite a local edit; the UI Edit tab is a disabled stub and the server has no write path. Every read still goes through `assertDocumentPath` (no absolute paths, no `..`, no excluded dirs). Evidence: `server/src/modules/project-context/documents.ts:28`.
- **Which documents, in what order.** Paths = agent's attached docs, then each enabled skill's, deduped first-wins (`resolveSpecPaths`, `injection.ts:48`), then stable-grouped by kind spec → doc → insight → other (`orderSpecPathsByKind`, `injection.ts:19`) and prefixed `[kind] path` (`formatSpecText`, `injection.ts:27`) so the model knows what each text is. The Skill editor "Serializes as" preview uses the same `groupPathsByKind` from the shared contract, so the preview matches the prompt. Evidence: `server/src/modules/reviews/run-executor.ts:267-275`.
- **Untrusted and fail-soft.** Spec text is repo content, so reviewer-core wraps each chunk with `wrapUntrusted('spec-i', …)` and appends `INJECTION_GUARD` to the system prompt (`reviewer-core/src/prompt.ts:93,103`); run-executor passes raw text and never wraps twice. An unreadable/stale path goes to `missing` and the run continues (`run-executor.ts:275`); the run trace shows specs read and missing.
- **Budget is a warning, not a cut.** `PROJECT_CONTEXT_TOKEN_BUDGET = 8000` (shared contract, `project-context.ts:33`); the Agent/Skill Context tabs warn when the attached documents exceed it, so the author trims the attachment list instead of the server silently truncating a spec mid-text.
