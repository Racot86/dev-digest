# Blast Radius — server spec (L04 homework)
<!-- generated from: server/src/modules/blast/{map,repository,routes}.ts, server/src/modules/repo-intel/service.ts, docs/plans/blast-radius.md -->

## What it does
`GET /pulls/:id/blast` tells a reviewer what else a PR's diff can reach: the changed symbols, their
callers (`file:line`) and the HTTP endpoints / cron jobs that live in the caller files. The data comes
from the READY repo-intel index through one `container.repoIntel.getBlastRadius` call. No re-parsing,
no model call, no migration, no new dependency.

## Route and contract
- Module `server/src/modules/blast/` (`repository.ts` loader → `routes.ts` → pure `map.ts`), registered statically in `modules/index.ts`.
- Request: `params: IdParams` (uuid; otherwise 400). Response `200`: the `BlastRadius` contract, enforced by the Fastify response schema (an invalid body becomes a 500, never a leak). Unknown PR / other workspace → 404.
- Contract additions (additive, optional, identical in both vendored `brief.ts` copies): `stats`, `limits`, `degraded`, `reason` (`BlastDegradedReason`), `unattributed_endpoints`, `downstream[].file`, `downstream[].rank`. The route ALWAYS fills `stats`, `limits`, `degraded`; `reason` iff `degraded`.
- `pr_files` is written by `GET /pulls/:id`; an unopened PR yields `[]` → `degraded: true, reason: 'no_changed_files'`, not an error.
- One info log per request via `req.log`: `blast: read repo-intel index` with `prId, repoId, indexStatus, changedFiles, symbols, callers, source ('index' | 'fallback'), degraded, durationMs`. `source: 'index'` is the proof that no AST / import-graph rebuild happened.

## Decisions
- **D1 Own module** mirroring `smart-diff/`. The route calls `getBlastRadius` once plus `getIndexState` once (one row read) to detect a `partial` index, which the facade reports as `degraded: false`.
- **D2 Grouping.** One `downstream` entry per distinct `viaSymbol` with ≥ 1 caller (after D4). Changed symbols without callers stay only in `changed_symbols`. `downstream[i].file` = first declaring file of that name in `changedSymbols`.
- **D3 Endpoint/cron attribution.** A group's `endpoints_affected` / `crons_affected` = sorted unique union of `factsByFile[caller.file]` over its callers. Without `factsByFile` (ripgrep path) the flat `impactedEndpoints` go to `unattributed_endpoints`.
- **D4 Self-file exclusion + per-symbol cap.** The persistent path (`tryPersistentBlast`) used to keep references from the declaring file and capped callers globally (`callers.slice(0, MAX_CALLERS_PER_SYMBOL)`). It now drops self-file references and caps per `viaSymbol`; `factsByFile` is built from the KEPT callers. The mapper repeats both rules defensively.
- **D5 Ordering is server-side.** `downstream` by `rank` (max caller rank) desc, caller count desc, `symbol` asc; callers by rank desc, `file`, `line`. Clients and MCP never re-sort.
- **D6 Stats.** `symbols = changed_symbols.length`; `callers = Σ callers`; `endpoints = |∪ endpoints_affected ∪ unattributed_endpoints|`; `crons = |∪ crons_affected|`. `summary` is an English sentence built from these numbers.
- **D7 Degraded.** `degraded = result.degraded || indexStatus === 'partial'`; `reason = result.reason ?? 'index_partial' (partial) ?? 'no_data'`; empty changed-file list → `no_changed_files`.
- **D8 Limits.** `limits = { max_callers_per_symbol: MAX_CALLERS_PER_SYMBOL, bfs_depth: BFS_DEPTH }` from the repo-intel barrel. Blast callers are direct references; `BFS_DEPTH` belongs to `getCriticalPaths` and is sent for honesty only.

## Degraded table (facade → response)
| Facade result | `degraded` | `reason` |
|---|---|---|
| persistent index, status `full` | false | — |
| persistent index, status `partial` | true | `index_partial` |
| ripgrep fallback (flag off, no index, failed) | true | facade's `reason` (today always `no_data`) |
| no changed files | true | `no_changed_files` |

## Tests
| File | Covers |
|---|---|
| `test/blast-map.test.ts` | grouping, self-file drop, attribution, ordering, stats, degraded cases, per-symbol cap, contract parse |
| `test/repo-intel-blast-persistent.test.ts` | facade: per-symbol cap, self-file exclusion, `factsByFile` of kept callers |
| `test/blast-route.test.ts` | 200 + contract, facade called once, 404, 400, serialization 500, log line, no `llm` on the container |
| `test/blast.it.test.ts` | loader against Postgres: workspace scoping, sorted file paths |
