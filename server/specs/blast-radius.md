# Blast Radius — server spec (L04 homework)
<!-- generated from: server/src/modules/blast/{map,history,service,repository,routes,constants}.ts, server/src/modules/repo-intel/service.ts, docs/plans/blast-radius.md -->

## What it does
`GET /pulls/:id/blast` tells a reviewer what else a PR's diff can reach: the changed symbols, their
callers (`file:line`) and the HTTP endpoints / cron jobs that live in the caller files. The data comes
from the READY repo-intel index through one `container.repoIntel.getBlastRadius` call. No re-parsing,
no model call, no migration, no new dependency.

## Route and contract
- Module `server/src/modules/blast/`: `routes.ts` (validate → call service → reply) → `service.ts` (`BlastService`, built from the container: load inputs → ONE `getBlastRadius` → ONE `getIndexState` → `repoIntel.getBlastLimits()` → pure `map.ts`) → `repository.ts` loaders. Registered statically in `modules/index.ts`. The module never imports repo-intel constants at runtime; limits come through the facade (`RepoIntel.getBlastLimits()`).
- Request: `params: IdParams` (uuid; otherwise 400). Response `200`: the `BlastRadius` contract, enforced by the Fastify response schema (an invalid body becomes a 500, never a leak). Unknown PR / other workspace → 404.
- Contract additions (additive, optional, identical in both vendored `brief.ts` copies): `stats`, `limits`, `degraded`, `reason` (`BlastDegradedReason`), `unattributed_endpoints`, `downstream[].file`, `downstream[].rank`. The route ALWAYS fills `stats`, `limits`, `degraded`; `reason` iff `degraded`.
- `pr_files` is written by `GET /pulls/:id`; an unopened PR yields `[]` → `degraded: true, reason: 'no_changed_files'`, not an error.
- One info log per request via `req.log`: `blast: read repo-intel index` with `prId, repoId, indexStatus, changedFiles, symbols, callers, source ('index' | 'fallback'), degraded, durationMs`. `source: 'index'` is the proof that no AST / import-graph rebuild happened.

## Decisions
- **D1 Own module** mirroring `smart-diff/`. The route calls `getBlastRadius` once plus `getIndexState` once (one row read) to detect a `partial` index, which the facade reports as `degraded: false`.
- **D2 Grouping.** One `downstream` entry per distinct `viaSymbol` with ≥ 1 caller (after D4). Changed symbols without callers stay only in `changed_symbols`. `downstream[i].file` = first declaring file of that name in `changedSymbols`.
- **D3 Endpoint/cron attribution.** A group's `endpoints_affected` / `crons_affected` = sorted unique union of `factsByFile[caller.file]` over its callers. Without `factsByFile` (ripgrep path) the flat `impactedEndpoints` go to `unattributed_endpoints`.
- **D4 Self-file exclusion + per-symbol cap.** The persistent path (`tryPersistentBlast`) used to keep references from the declaring file and capped callers globally. It now drops self-file references and caps per declaration; `factsByFile` is built from the KEPT callers. The mapper repeats both rules defensively. The cap is DETERMINISTIC: rows are sorted by rank desc, file asc, line asc (then symbol, decl file) BEFORE dedup and the cap, so the same callers survive on every call.
- **D4b Same name in several changed files.** `BlastCallerRow.viaFile` carries the reference's resolved `decl_file` (persistent path) or the changed symbol's file (ripgrep path). Grouping and self-file exclusion are per (symbol name, declaring file): two files declaring `foo` give two `downstream` entries with the same `symbol` and different `file` (clients must key by `file + symbol`). When `viaFile` is absent (a `decl_file`-less source) the mapper falls back to name-level grouping, and the facade excludes self-file callers by name. Limitation: a reference whose `decl_file` is NULL is not asserted as a caller at all (precision over recall), so it cannot be misattributed.
- **D5 Ordering is server-side.** `downstream` by `rank` (max caller rank) desc, caller count desc, `symbol` asc; callers by rank desc, `file`, `line`. Clients and MCP never re-sort.
- **D6 Stats.** `symbols = changed_symbols.length`; `callers = Σ callers`; `endpoints = |∪ endpoints_affected ∪ unattributed_endpoints|`; `crons = |∪ crons_affected|`. `summary` is an English sentence built from these numbers.
- **D7 Degraded.** `degraded = result.degraded || indexStatus === 'partial'`. `reason`: empty changed-file list → `no_changed_files`; else the service-derived index reason (`deriveIndexReason`, below); else `index_partial` for a partial index; else the facade's reason (`no_data`).
- **D8 Limits.** `limits = { max_callers_per_symbol, bfs_depth }` from `container.repoIntel.getBlastLimits()` (implemented from `repo-intel/constants.ts`). Blast callers are direct references; `BFS_DEPTH` belongs to `getCriticalPaths` and is sent for honesty only.

## Degraded reasons
`deriveIndexReason(config.repoIntelEnabled, indexState)` (first match wins):
| Observable condition | `reason` | Can occur today? |
|---|---|---|
| repo-intel feature flag off | `flag_off` | yes |
| index state `failed` | `index_failed` | yes |
| index state stamped `degradedReason: 'repo_too_large'` | `repo_too_large` | NO — the indexer never writes it: an oversized repo is bounded to `MAX_INDEXED_FILES` and ends `partial`, so it shows as `index_partial`. Wired for when the pipeline stamps it. |
| index state `partial` | `index_partial` (also `degraded: true` although the facade says false) | yes |
| none of the above (no index row, plain `degraded`) | `no_data` (facade's reason) | yes |
| no changed files | `no_changed_files` (overrides the above) | yes |

## Prior PRs touching these files — `GET /pulls/:id/history`
- Response: the existing `PrHistory` contract (`history[{ pr_number, title, merged_at, author, files_overlap[], notes }]`), validated by a response schema; workspace-scoped; unknown PR → 404.
- Data (GitHub, through `container.github()`): `listMergedPullRequests` (recently closed, merged only, newest merge first) and `listPullRequestFiles` — two new methods on the `GitHubClient` port (`vendor/shared/adapters.ts`, octokit adapter, mock adapter). The current PR is excluded; up to `HISTORY_SCAN_LIMIT` (15) PRs are scanned; those sharing ≥ 1 path with the current PR's persisted `pr_files` are kept; `files_overlap` = sorted shared paths; `notes` = `"<n> of <m> changed files"` (pure `history.ts`, no model); at most `HISTORY_MAX_ITEMS` (5) items.
- Best-effort: no token / any GitHub error → `{ history: [] }` + a `blast: pr history unavailable` warn log, never a 500; failures are not cached. A PR with no persisted files (never opened) returns `[]` without calling GitHub.
- Cache: in memory per (repoId, head sha), `HISTORY_CACHE_TTL_MS` = 10 min, at most `HISTORY_CACHE_MAX_ENTRIES` entries (oldest evicted). Constants live in `blast/constants.ts`. Per-process: a restart or a second instance refetches.
- `PR files` listing is capped at 3 pages (300 files) per PR.

## Tests
| File | Covers |
|---|---|
| `test/blast-map.test.ts` | grouping, self-file drop, attribution, ordering, stats, degraded cases, per-symbol cap, contract parse |
| `test/repo-intel-blast-persistent.test.ts` | facade: per-symbol cap, deterministic cap, same name in two files, self-file exclusion, `factsByFile` of kept callers, `getBlastLimits` |
| `test/blast-history.test.ts` | pure overlap helper; history route: overlap, excludes self, scan/result caps, cache per head sha, error/no token → empty, 404 |
| `test/contracts.test.ts` | additive `BlastRadius` fields, bogus reason rejected, old payload parses |
| `test/blast-route.test.ts` | 200 + contract, derived reasons (flag/failed/too large/partial), facade called once, 404, 400, serialization 500, log line, no `llm` on the container |
| `test/blast.it.test.ts` | loader against Postgres: workspace scoping, sorted file paths |
