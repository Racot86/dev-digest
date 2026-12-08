# Development Plan: Blast Radius (L04 homework)

## Overview
A reviewer sees what else a PR's diff can reach: the changed symbols, their callers (`file:line`,
opening GitHub at that line), and the HTTP endpoints / cron jobs living in the caller files. Data
comes from the ready repo-intel index through ONE call to `container.repoIntel.getBlastRadius`;
no re-parsing, no model call, no migration, no new dependency. The same answer is exposed to
agents by the `devdigest_get_blast_radius` MCP tool.

## Requirements
P1 (must)
- R1: A "Blast radius" block on the PR Overview tab, rendered next to (after) `IntentCard`.
- R2: Summary row with four counts: symbols changed, callers, endpoints, crons.
- R3: Per changed symbol: its callers as `file:line`, then its endpoint chips.
- R4: On a test PR changing a shared helper the block shows ≥ 2 real callers and ≥ 1 HTTP endpoint (manual check, T-B7).
- R5: Clicking a caller opens that exact line on GitHub (`githubBlobUrl(repoFullName, headSha, file, line)`, new tab).
- R6: No callers → clear text (`noDownstream`); index degraded/partial → a SEPARATE badge with the reason.
- R7: `devdigest_get_blast_radius` returns the same map as the page (same route, same order, same numbers).

P2
- R8: The route reads the ready index (log line proves it; no AST/import-graph rebuild in the route).
- R9: Response validated by the `BlastRadius` contract (Fastify response schema).
- R10: Flat → grouped mapping is a pure helper with a unit test.
- R11: No LLM call anywhere on the path.
- R12: The file declaring a symbol never appears among that symbol's callers (asserted by a mapper test AND fixed in the facade's persistent path, see D4).
- R13: Limits (`MAX_CALLERS_PER_SYMBOL`, `BFS_DEPTH`) come from `server/src/modules/repo-intel/constants.ts`; the client never hard-codes them.
- R14: `degraded` + `reason` reach the UI.
- R15: MCP tool follows the lab rules: read-only, short "when to call" description, clear args, helpful unknown repo/PR error.

P3
- R16: Symbols are collapsible.
- R17: Crons are shown separately from endpoints.
- R18: Symbols ordered by importance (max caller rank, desc).
- R19: A Re-sync button next to the degraded badge calls `POST /repos/:id/resync` and refetches.
- R20: Every UI string comes from `client/messages/en/blast.json`.

Delivery
- R21: Hermetic server tests, client tests, `server/specs/blast-radius.md`, `client/specs/blast-radius.md`, MCP README update.

## Key decisions (state them in the specs)
- D1 **Own module** `server/src/modules/blast/` mirroring `smart-diff/`: `repository.ts` (loader) → `routes.ts` (factory `createBlastRoutes(deps?)`) → pure `map.ts`. The route calls `getBlastRadius` exactly once, plus `getIndexState` once (a single row read) to detect a `partial` index, which the facade reports as `degraded: false`.
- D2 **Grouping.** One `downstream` entry per distinct `viaSymbol` that has ≥ 1 caller (after D4 filtering). Changed symbols without callers stay only in `changed_symbols`. `downstream[i].file` = the first declaring file of that name in `changedSymbols`.
- D3 **Endpoint/cron attribution.** A group's `endpoints_affected` / `crons_affected` = sorted unique union of `factsByFile[caller.file]` over the group's callers. If `factsByFile` is absent (degraded ripgrep path), endpoints cannot be attributed: the flat `impactedEndpoints` go to the new top-level `unattributed_endpoints`.
- D4 **Self-file exclusion + per-symbol cap.** Verified gap: the persistent path (`tryPersistentBlast`, `service.ts:340-386`) does NOT skip references from the declaring file (only the ripgrep path does, `service.ts:273`) and caps callers GLOBALLY with `callers.slice(0, MAX_CALLERS_PER_SYMBOL)` (`service.ts:386`), not per symbol. T-A2 fixes both inside the facade; the mapper (T-A3) also drops self-file callers and caps per symbol defensively, so the contract guarantee holds regardless of the source.
- D5 **Ordering is server-side, single source.** `downstream` sorted by `rank` (max caller rank) desc, then caller count desc, then `symbol` asc; callers inside a group by rank desc, `file` asc, `line` asc. Client and MCP preserve the order; they never re-sort (R7).
- D6 **Stats.** `symbols = changed_symbols.length`; `callers = Σ downstream[i].callers.length`; `endpoints = |∪ endpoints_affected ∪ unattributed_endpoints|`; `crons = |∪ crons_affected|`. `summary` is an English string built only from these numbers (used by MCP; the UI renders stats via i18n, not `summary`).
- D7 **Degraded.** `degraded = result.degraded === true || indexState.status === 'partial'`; `reason = result.reason ?? ('index_partial' when partial)`. With an empty changed-file list the facade is still called once (it returns its own empty degraded result) and the mapper sets `reason: 'no_changed_files'`.
- D8 **Limits.** The route sends `limits: { max_callers_per_symbol: MAX_CALLERS_PER_SYMBOL, bfs_depth: BFS_DEPTH }` imported from the repo-intel barrel `../repo-intel/index.js`. The UI shows only "up to {max} callers per symbol" (the blast callers are direct references; `BFS_DEPTH` is used by `getCriticalPaths`, not blast — see Risks).
- D9 **Links.** `repoFullName` and `head_sha` are already on the PR page (`page.tsx:95`, `pr.head_sha`); they are passed as props, NOT added to the contract. Missing either → caller rendered as plain `file:line` text.
- D10 **Re-sync.** Reuse `useResyncRepoIntel(repoId)`. On success: invalidate `["blast", prId]` and poll blast every `BLAST_POLL_MS` (3000) while the answer is still degraded, at most `BLAST_POLL_MAX_MS` (90 000). These are UI timings in the card's `constants.ts`, not domain limits.

## Affected modules & contracts
- server — new module `blast` (repository, map, routes), one line in `modules/index.ts`, facade fix in `repo-intel/service.ts`, tests, spec.
- client — new route-local `BlastRadiusCard`, hook `useBlastRadius`, `OverviewTab` + `page.tsx` props, `blast.json` keys, tests, spec.
- mcp-server — real `devdigest_get_blast_radius`, `getBlastRadius` client call, compact shaper, README.
- reviewer-core, e2e — no change.
- Contracts: **ADDITIVE EDIT of an existing shared contract (explicit callout)** — `server/src/vendor/shared/contracts/brief.ts` AND `client/src/vendor/shared/contracts/brief.ts` (identical). Only new optional fields; every existing `BlastRadius`/`PrBrief` payload still parses. `mcp-server` reads the server copy via its `@devdigest/shared` alias.

### Contract (exact — both slices code against this)
Replace the `// ---- Blast radius ----` section's `DownstreamImpact` and `BlastRadius` with the following (`ChangedSymbol`, `BlastCaller` unchanged):

```ts
export const DownstreamImpact = z.object({
  symbol: z.string(),
  callers: z.array(BlastCaller),
  endpoints_affected: z.array(z.string()),
  crons_affected: z.array(z.string()),
  /** Declaring file of `symbol` (first one if the name is declared in several changed files). */
  file: z.string().optional(),
  /** Max file_rank of this symbol's callers; 0 on the degraded path. Drives ordering. */
  rank: z.number().optional(),
});
export type DownstreamImpact = z.infer<typeof DownstreamImpact>;

export const BlastDegradedReason = z.enum([
  'flag_off',
  'index_failed',
  'index_partial',
  'repo_too_large',
  'no_data',
  'no_changed_files',
]);
export type BlastDegradedReason = z.infer<typeof BlastDegradedReason>;

export const BlastStats = z.object({
  symbols: z.number().int().nonnegative(),
  callers: z.number().int().nonnegative(),
  endpoints: z.number().int().nonnegative(),
  crons: z.number().int().nonnegative(),
});
export type BlastStats = z.infer<typeof BlastStats>;

export const BlastLimits = z.object({
  max_callers_per_symbol: z.number().int().positive(),
  bfs_depth: z.number().int().positive(),
});
export type BlastLimits = z.infer<typeof BlastLimits>;

export const BlastRadius = z.object({
  changed_symbols: z.array(ChangedSymbol),
  downstream: z.array(DownstreamImpact),
  summary: z.string(),
  // --- additive (L04), all optional so existing PrBrief payloads still parse ---
  stats: BlastStats.optional(),
  limits: BlastLimits.optional(),
  degraded: z.boolean().optional(),
  reason: BlastDegradedReason.optional(),
  /** Endpoints found on the degraded path that cannot be tied to one symbol. */
  unattributed_endpoints: z.array(z.string()).optional(),
});
export type BlastRadius = z.infer<typeof BlastRadius>;
```
The `/pulls/:id/blast` route ALWAYS fills `stats`, `limits`, `degraded` (boolean) and fills `reason` iff `degraded`.

## Architecture changes
- `server/src/vendor/shared/contracts/brief.ts`, `client/src/vendor/shared/contracts/brief.ts` — ports: contract above.
- `server/src/modules/repo-intel/service.ts` — infrastructure/indexer facade: per-symbol cap + self-file exclusion in `tryPersistentBlast` (D4).
- `server/src/modules/blast/map.ts` — application, pure: `toBlastRadius(result: BlastResult, ctx: { changedFiles: string[]; indexStatus?: IndexStatus; limits: BlastLimits }): BlastRadius`.
- `server/src/modules/blast/repository.ts` — infrastructure: `loadBlastInputs(db, workspaceId, prId): Promise<{ repoId: string; changedFiles: string[] } | null>` (workspace-scoped `pull_requests` + `pr_files.path`).
- `server/src/modules/blast/routes.ts` — transport: `createBlastRoutes(deps?: { loadInputs?: BlastLoader })`, default export; `GET /pulls/:id/blast`, `schema: { params: IdParams, response: { 200: BlastRadius } }`.
- `server/src/modules/index.ts` — register `blast`.
- `client/src/lib/hooks/blast.ts` — `useBlastRadius(prId, opts?: { poll?: boolean })`, key `["blast", prId]`.
- `client/src/app/repos/[repoId]/pulls/[number]/_components/BlastRadiusCard/` — container `BlastRadiusCard.tsx` (`"use client"`, hooks + states) → presentational `BlastRadiusView.tsx`, `BlastSymbolRow.tsx`, `DegradedBadge.tsx`; `helpers.ts`, `constants.ts`, `styles.ts`, `index.ts`.
- `mcp-server/src/core/blast.ts` — application, pure: `compactBlast(b: BlastRadius)`.

```mermaid
flowchart LR
  subgraph A[Slice A - server]
    A1[A1 contract x2] --> A3[A3 mapper]
    A2[A2 facade fix] --> A4[A4 loader+route]
    A3 --> A4 --> A5[A5 spec+insights]
  end
  subgraph B[Slice B - client + MCP]
    B1[B1 strings] --> B4[B4 card]
    B2[B2 hook] --> B4
    B3[B3 helpers] --> B4 --> B5[B5 Overview wiring]
    B6[B6 MCP tool]
  end
  A1 -. typecheck .-> B2
  A1 -. typecheck .-> B3
  A1 -. typecheck .-> B6
  A4 --> B7[B7 verify + specs]
  B5 --> B7
  B6 --> B7
  A5 --> B7
```

## Phased tasks

Slice B may START immediately (the contract is spelled out above); its typecheck/test acceptance runs once A1 is on the branch (A1 is the first, smallest task).

### Slice A — server (implementer A; owns only these paths)

- **T-A1 — Contract additions in both vendored copies**
  - **Action:** Apply the "Contract (exact)" block to both `brief.ts` copies; touch nothing else. Make sure `BlastDegradedReason`, `BlastStats`, `BlastLimits` are exported through the existing barrel (`contracts/brief.ts` is already re-exported by `index.ts` — verify, edit nothing else). In `server/test/contracts.test.ts` extend the `'Intent / BlastRadius / Risks / PrHistory'` case: old payload still parses; a full payload with `stats`, `limits`, `degraded: true`, `reason: 'index_partial'`, `unattributed_endpoints`, `downstream[].file/rank` parses; `reason: 'bogus'` is rejected.
  - **Module:** server + client · **Type:** core
  - **Skills to use:** zod, typescript-expert
  - **Owned paths:** `server/src/vendor/shared/contracts/brief.ts`, `client/src/vendor/shared/contracts/brief.ts`, `server/test/contracts.test.ts`
  - **Depends-on:** none · **Risk:** low
  - **Known gotchas:** The two copies are hand-maintained, not synced (server INSIGHTS 2026-06-14). `mcp-server` compiles against the SERVER copy. Additive optional fields only — no fixture break (server INSIGHTS, contracts fixture entry).
  - **Acceptance:** `diff server/src/vendor/shared/contracts/brief.ts client/src/vendor/shared/contracts/brief.ts` prints nothing; `cd server && pnpm vitest run contracts` green; `pnpm typecheck` green in `server/` and `client/`.

- **T-A2 — Facade: per-symbol cap + self-file exclusion (persistent path)**
  - **Action:** In `tryPersistentBlast` build `declFilesByName: Map<string, Set<string>>` from `declRows`; skip a resolved caller when `declFilesByName.get(c.toSymbol)?.has(c.fromPath)`. Replace the global `callers.slice(0, MAX_CALLERS_PER_SYMBOL)` with a per-`viaSymbol` cap (keep the rank-desc order, take the first `MAX_CALLERS_PER_SYMBOL` of each symbol). Compute `callerFiles` / `factsByFile` from the KEPT callers. No other behaviour change. New test `server/test/repo-intel-blast-persistent.test.ts` patching `svc.repo` like `repo-intel-facade-degraded.test.ts` (state `full`, flag on): (a) symbol `foo` declared in `src/a.ts` with 25 callers in other files + `bar` with 3 → 20 + 3 callers returned; (b) a reference from `src/a.ts` to `foo` is absent from `callers`; (c) `factsByFile` has no key for a dropped file.
  - **Module:** server · **Type:** backend
  - **Skills to use:** onion-architecture, typescript-expert, drizzle-orm-patterns (read-only understanding of `getResolvedCallers`)
  - **Owned paths:** `server/src/modules/repo-intel/service.ts`, `server/test/repo-intel-blast-persistent.test.ts`
  - **Depends-on:** none · **Risk:** medium (shared facade; `getCallerSignatures`/smart-diff consumers must stay green)
  - **Known gotchas:** Consumers reach repo-intel only via `container.repoIntel` (server AGENTS). Server is ESM — `.js` in relative imports. Do not touch the ripgrep fallback path.
  - **Acceptance:** `cd server && pnpm vitest run repo-intel` green (new + existing facade tests); `pnpm typecheck` green; `grep -n "callers.slice(0, MAX_CALLERS_PER_SYMBOL)" server/src/modules/repo-intel/service.ts` prints nothing.

- **T-A3 — Pure mapper `toBlastRadius` (test first)**
  - **Action:** Write `server/test/blast-map.test.ts` first, then `server/src/modules/blast/map.ts` implementing D2, D3, D4 (defensive filter + per-symbol cap using `ctx.limits.max_callers_per_symbol`), D5, D6, D7. Caller mapping: `{ name: row.symbol, file: row.file, line: row.line }`. Cases: (1) flat callers of two symbols → two groups, callers grouped by `viaSymbol`; (2) **a caller whose file is the declaring file of its `viaSymbol` is dropped** (R12) and a caller in that same file for a DIFFERENT symbol is kept; (3) endpoints/crons attributed from `factsByFile` of the group's caller files, deduped + sorted, crons separate from endpoints; (4) ordering by max rank desc, tie → caller count desc → name asc; callers inside a group by rank/file/line; (5) stats numbers + `summary` contains each number; (6) symbol with no callers → only in `changed_symbols`, `downstream: []`, `stats.callers === 0`; (7) degraded ripgrep shape (no `factsByFile`) → `degraded: true`, `reason: 'no_data'`, endpoints in `unattributed_endpoints` and counted in `stats.endpoints`; (8) `indexStatus: 'partial'` + `degraded: false` → `degraded: true`, `reason: 'index_partial'`; (9) `changedFiles: []` → `reason: 'no_changed_files'`; (10) 25 callers for one symbol → 20 (cap from `ctx.limits`, the test imports `MAX_CALLERS_PER_SYMBOL` from `repo-intel/constants.js`, no literal 20); (11) every output passes `BlastRadius.parse`.
  - **Module:** server · **Type:** core
  - **Skills to use:** onion-architecture, typescript-expert, zod
  - **Owned paths:** `server/src/modules/blast/map.ts`, `server/test/blast-map.test.ts`
  - **Depends-on:** T-A1 · **Risk:** low
  - **Known gotchas:** `map.ts` imports only TYPES (`BlastResult`, `IndexStatus` from `../repo-intel/index.js`; `BlastRadius`, `BlastLimits` from `@devdigest/shared`) — no Fastify/Drizzle/`db`. Test filename must not end in `.it.test.ts`.
  - **Acceptance:** `cd server && pnpm vitest run blast-map` green with all 11 cases; `grep -nE "fastify|drizzle|db/" server/src/modules/blast/map.ts` prints nothing; `grep -nE "\b20\b" server/src/modules/blast/map.ts` prints nothing.

- **T-A4 — Loader, route, registration, route tests**
  - **Action:** `repository.ts`: `loadBlastInputs` selects the PR by `(workspaceId, prId)` (`null` if absent → 404) and `pr_files.path` ordered asc. `routes.ts` (pattern of `smart-diff/routes.ts`): `getContext` → loader → `container.repoIntel.getBlastRadius(repoId, changedFiles)` exactly once → `container.repoIntel.getIndexState(repoId)` → `toBlastRadius(...)` with `limits` from `MAX_CALLERS_PER_SYMBOL`/`BFS_DEPTH` (barrel import, D8). Log once: `req.log.info({ prId, repoId, changedFiles: n, source: result.degraded ? 'fallback' : 'index', degraded, callers: stats.callers }, 'blast: read repo-intel index')`. Add `blast` to `modules/index.ts`. Tests `server/test/blast-route.test.ts` (fake container with `repoIntel: { getBlastRadius: vi.fn(), getIndexState: vi.fn() }`, injected loader): 200 + `BlastRadius.parse` ok; `getBlastRadius` called once with `(repoId, files)`; loader got `('ws', PR_ID)`; 404 for unknown/cross-workspace PR (loader `null`) and facade NOT called; 400 for non-uuid; response-schema serialization is active (a facade caller row with a non-integer `line`, e.g. `1.5`, makes the route answer 500 instead of leaking an invalid body); log line captured via `Fastify({ logger: { level: 'info', stream } })` contains `"blast: read repo-intel index"` and `"source":"index"`; no `llm` member is touched on the container (the fake has none — a call would throw). `server/test/blast.it.test.ts` (Postgres): loader returns `null` for a PR of another workspace and the PR's file paths for its own.
  - **Module:** server · **Type:** backend
  - **Skills to use:** onion-architecture, fastify-best-practices, drizzle-orm-patterns, zod, security (workspace scoping / IDOR)
  - **Owned paths:** `server/src/modules/blast/repository.ts`, `server/src/modules/blast/routes.ts`, `server/src/modules/index.ts`, `server/test/blast-route.test.ts`, `server/test/blast.it.test.ts`
  - **Depends-on:** T-A2, T-A3 · **Risk:** low
  - **Known gotchas:** `pr_files` is written only by `GET /pulls/:id` (server INSIGHTS 2026-11-28) — an unopened PR yields `[]` → `no_changed_files`, not an error. `blast → repo-intel` barrel import is a known cross-module edge class (depcruise `warn`); do not import `repo-intel/pipeline/**` or `repository.ts`. Routes must not touch `db/schema` directly — only via `repository.ts`.
  - **Acceptance:** `cd server && pnpm vitest run blast-route` green; `pnpm vitest run blast.it` green with Docker up; `pnpm test` and `pnpm typecheck` green; `grep -n "blast" server/src/modules/index.ts` shows the import + registry entry.

- **T-A5 — Server spec + insights**
  - **Action:** `server/specs/blast-radius.md`: route, contract additions, D1–D8, degraded table (facade reason → `reason`), test map. Add a line to `server/specs/README.md`. Append (engineering-insights skill, append-only) the D4 facade finding to `server/INSIGHTS.md`.
  - **Module:** server · **Type:** backend
  - **Skills to use:** engineering-insights, mermaid-diagram
  - **Owned paths:** `server/specs/blast-radius.md`, `server/specs/README.md`, `server/INSIGHTS.md`
  - **Depends-on:** T-A4 · **Risk:** low
  - **Known gotchas:** never `Write` over `INSIGHTS.md`.
  - **Acceptance:** spec exists and names every D-item; `git diff server/INSIGHTS.md` shows only added lines.

### Slice B — client + MCP (implementer B; owns only these paths)

- **T-B1 — Strings in `blast.json`**
  - **Action:** Keep all existing keys. Add: `title` "Blast radius", `loading` "Reading the repo index…", `error` "Could not load the blast radius.", `retry` "Retry", `degradedBadge` "Index incomplete", `reason.{flag_off,index_failed,index_partial,repo_too_large,no_data,no_changed_files}` (one short phrase each, e.g. "Index is turned off", "Indexing failed", "Index is partial", "Repo too large to index", "Repo not indexed yet", "PR files not loaded yet"), `resync` "Re-sync index", `resyncing` "Re-syncing…", `resyncFailed` "Re-sync failed", `endpoints` "Endpoints", `crons` "Cron jobs", `unattributed` "Endpoints (not tied to a symbol)", `declaredIn` "in {file}", `limitNote` "Up to {max} callers per symbol", `expand` "Show callers of {symbol}", `collapse` "Hide callers of {symbol}".
  - **Module:** client · **Type:** ui
  - **Skills to use:** frontend-architecture
  - **Owned paths:** `client/messages/en/blast.json`
  - **Depends-on:** none · **Risk:** low
  - **Known gotchas:** A missing key renders the raw key, not an error (client INSIGHTS 2026-06-14); key names are the contract for T-B3/T-B4.
  - **Acceptance:** `node -e "const m=require('./client/messages/en/blast.json');const g=(p)=>p.split('.').reduce((o,k)=>o&&o[k],m);for(const k of ['title','loading','error','degradedBadge','reason.index_partial','reason.no_changed_files','resync','resyncing','endpoints','crons','limitNote','noDownstream','callerCount','stat.symbols','stat.callers','stat.endpoints','stat.crons'])if(!g(k))throw new Error(k)"` exits 0 from repo root.

- **T-B2 — `useBlastRadius` hook**
  - **Action:** `client/src/lib/hooks/blast.ts`: `useBlastRadius(prId, opts?: { poll?: boolean })` → `useQuery({ queryKey: ["blast", prId], queryFn: () => api.get<BlastRadius>(\`/pulls/${prId}/blast\`), enabled: prId != null, refetchInterval: (q) => opts?.poll && q.state.data?.degraded ? BLAST_POLL_MS : false })` — `BLAST_POLL_MS` passed in by the caller or kept in the hook file as a UI timing constant. Export from `client/src/lib/hooks/index.ts`.
  - **Module:** client · **Type:** ui
  - **Skills to use:** react-best-practices, next-best-practices, typescript-expert
  - **Owned paths:** `client/src/lib/hooks/blast.ts`, `client/src/lib/hooks/index.ts`
  - **Depends-on:** T-A1 (typecheck only) · **Risk:** low
  - **Known gotchas:** `import type { BlastRadius } from "@devdigest/shared"` ONLY — a runtime import breaks the Next build while tests/typecheck stay green (client INSIGHTS 2026-11-28).
  - **Acceptance:** `cd client && pnpm typecheck` green; `grep -n "^import {.*@devdigest/shared" client/src/lib/hooks/blast.ts` prints nothing.

- **T-B3 — Pure view helpers (test first)**
  - **Action:** `BlastRadiusCard/helpers.ts` + `helpers.test.ts`: `callerHref(repoFullName, headSha, caller)` → `githubBlobUrl(...)` or `null` when either is missing; `callerLabel(c)` → `` `${file}:${line}` ``; `statItems(stats)` → ordered `[{ key: "symbols", value }, callers, endpoints, crons]` (keys typed `satisfies` the `stat.*` message keys); `reasonKey(reason)` → `` `reason.${reason}` `` with fallback `reason.no_data` when undefined. Tests: href pins sha + `#L{line}`; encodes a path with spaces; `null` without sha; stat order; reason fallback.
  - **Module:** client · **Type:** ui
  - **Skills to use:** frontend-architecture, typescript-expert, react-testing-library
  - **Owned paths:** `client/src/app/repos/[repoId]/pulls/[number]/_components/BlastRadiusCard/helpers.ts`, `.../BlastRadiusCard/helpers.test.ts`
  - **Depends-on:** T-A1 (typecheck only) · **Risk:** low
  - **Known gotchas:** `vitest run "src/app/repos/[repoId]/…"` finds nothing (brackets = glob class) — filter by file name.
  - **Acceptance:** `cd client && pnpm vitest run BlastRadiusCard/helpers` green; no literal `20`/`2` limit in the folder (`grep -rnE "\b(20|BFS)\b" client/src/app/repos/*/pulls/*/_components/BlastRadiusCard` prints nothing).

- **T-B4 — `BlastRadiusCard` components + tests**
  - **Action:** In `_components/BlastRadiusCard/`: `BlastRadiusCard.tsx` (`"use client"` container; props `{ prId, repoId, repoFullName, headSha }`; `useBlastRadius(prId, { poll })`, `useResyncRepoIntel(repoId)`; on resync success invalidate `["blast", prId]`, set `poll` until not degraded or `BLAST_POLL_MAX_MS` elapsed; early-return states: loading text, error with `role="alert"` + retry `refetch`). `BlastRadiusView.tsx` (presentational, props `{ data, repoFullName, headSha, onResync, resyncPending, resyncError }`): header `SectionLabel` `title`; `DegradedBadge` (badge `degradedBadge` + `reasonKey` text + Re-sync button) when `data.degraded`; summary row of four numbers from `statItems`; `downstream.length === 0` → `t("noDownstream", { count: stats.symbols })`; else list of `BlastSymbolRow` in server order; `unattributed_endpoints` chips block; footnote `limitNote` with `limits.max_callers_per_symbol`. `BlastSymbolRow.tsx`: button with `aria-expanded` + `expand`/`collapse` aria-label toggling the body (first row open by default, others collapsed); header shows symbol, `declaredIn`, `callerCount`; body: callers list (anchor `target="_blank" rel="noopener noreferrer"`, text `file:line`, or plain text when href null), then `endpoints` chips, then a separate `crons` chips group (each group hidden when empty). `constants.ts` (`BLAST_POLL_MS`, `BLAST_POLL_MAX_MS`), `styles.ts`, `index.ts`. Use `@devdigest/ui` primitives (`Badge`, `SectionLabel`, `Button`) — verify icon names in `client/src/vendor/ui/icons.tsx`. Tests `BlastRadiusView.test.tsx` (props only, real `NextIntlClientProvider` with `messages/en/blast.json`): (1) happy path — 4 stat numbers visible, symbols in response order, first row expanded, caller link `href` = `https://github.com/o/r/blob/<sha>/src/x.ts#L12`, endpoint chip and cron chip in separate labelled groups, clicking the second row's toggle reveals its callers; (2) empty downstream → `noDownstream` text, no badge; (3) degraded → badge with reason text, clicking Re-sync calls `onResync`, button disabled while `resyncPending`. `BlastRadiusCard.test.tsx` (`vi.mock("@/lib/hooks/blast")` + `vi.mock` of the resync hook): loading text, then error `role="alert"`.
  - **Module:** client · **Type:** ui
  - **Skills to use:** frontend-architecture, react-best-practices, next-best-practices, react-testing-library, typescript-expert, security (link `rel`, no `dangerouslySetInnerHTML`)
  - **Owned paths:** `client/src/app/repos/[repoId]/pulls/[number]/_components/BlastRadiusCard/{BlastRadiusCard.tsx,BlastRadiusView.tsx,BlastSymbolRow.tsx,DegradedBadge.tsx,constants.ts,styles.ts,index.ts,BlastRadiusView.test.tsx,BlastRadiusCard.test.tsx}`
  - **Depends-on:** T-B1, T-B2, T-B3 · **Risk:** medium
  - **Known gotchas:** `@testing-library/user-event` is NOT installed — use `fireEvent` (client INSIGHTS 2026-12-04). No hard-coded strings; no `{count && …}` with numbers. Each component ≤ 200 lines. Do not mix `borderColor` shorthand with side longhands in styles (client INSIGHTS 2026-11-28).
  - **Acceptance:** `cd client && pnpm vitest run BlastRadius` green (all cases above); `pnpm typecheck` green; `grep -rn "\"[A-Z][a-z]\+ [a-z]" .../BlastRadiusCard/*.tsx` shows no user-visible literal strings.

- **T-B5 — Wire into Overview**
  - **Action:** `OverviewTab` gains props `repoId`, `repoFullName: string | null`, `headSha: string | null` and renders `<BlastRadiusCard …/>` right after `IntentCard` when `prId` is set. `page.tsx:150` passes `repoId`, `repoFullName`, `pr.head_sha`.
  - **Module:** client · **Type:** ui
  - **Skills to use:** next-best-practices, frontend-architecture
  - **Owned paths:** `client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/OverviewTab.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/page.tsx`
  - **Depends-on:** T-B4 · **Risk:** low
  - **Known gotchas:** none beyond import-type rule.
  - **Acceptance:** `cd client && pnpm typecheck && pnpm test` green; `cd client && pnpm build` succeeds (catches a runtime `@devdigest/shared` import).

- **T-B6 — MCP tool `devdigest_get_blast_radius`**
  - **Action:** `http/client.ts`: add `getBlastRadius(pullId): Promise<BlastRadius>` (`GET /pulls/${pullId}/blast`) and add it to `DevDigestClient`. `core/blast.ts`: pure `compactBlast(b)` → `{ summary, stats, degraded, reason?, limits, symbols: [{ symbol, file?, callers: ["path:line (callerName)"], endpoints, crons }], unattributed_endpoints? }` preserving server order (R7). `tools/get-blast-radius.ts`: `registerGetBlastRadius(server, client, { resolvePullId })`; input `{ repo: z.string().describe("Repository as 'owner/name' (or bare name if unambiguous)."), pr: z.number().int().positive().describe("Pull request number, e.g. 42.") }` (both required); description ≤ 2 sentences: "Map what a PR's changed symbols can affect: callers (file:line), HTTP endpoints and cron jobs, from the repo index. Call before judging the risk of a change or when a finding claims wider impact." Annotations `readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true`. Errors: resolver `{ error }` → `toolError(error)`; `ApiError` → `toolError` with `err.url` and status; degraded result is NOT an error (`toolOk` with `degraded` + `reason`). `index.ts`: pass `client` and `{ resolvePullId }`. README: tools table row, "when to call", example `pnpm call devdigest_get_blast_radius '{"repo":"owner/repo","pr":42}'`, remove "STUB" wording incl. the architecture diagram node and verification line.
  - **Module:** mcp-server · **Type:** backend
  - **Skills to use:** typescript-expert, zod, onion-architecture, security
  - **Owned paths:** `mcp-server/src/tools/get-blast-radius.ts`, `mcp-server/src/core/blast.ts`, `mcp-server/src/http/client.ts`, `mcp-server/src/index.ts`, `mcp-server/README.md`
  - **Depends-on:** T-A1 (typecheck only; alias points at the server copy) · **Risk:** low
  - **Known gotchas:** No `console.log` under `src/` (corrupts stdio). `noUncheckedIndexedAccess` — guard indexed access. Input schema is a raw Zod shape, not `z.object()` (mcp INSIGHTS 2026-06-26). API returns bare shapes, no envelope.
  - **Acceptance:** `cd mcp-server && pnpm typecheck` green; `grep -rn "console.log" mcp-server/src` prints nothing; `pnpm start </dev/null 2>/dev/null | wc -c` prints 0; with the stack up, `pnpm call devdigest_get_blast_radius '{"repo":"nope/nope","pr":1}'` returns an `isError` result listing available repos.

### Phase 3 — Verification (after both slices)

- **T-B7 — End-to-end check, client spec, insights**
  - **Action:** `client/specs/blast-radius.md` (states, ordering = server order, links, re-sync/poll, strings) + line in `client/specs/README.md`. Manual check with `./scripts/dev.sh`: open a PR that changes a shared helper (create one on the demo repo if none exists) → Overview shows ≥ 2 callers and ≥ 1 endpoint; click a caller → GitHub opens at `#L<line>` on the head sha; API log shows `blast: read repo-intel index` with `"source":"index"`; `curl -s localhost:3001/pulls/<id>/blast | jq .stats` equals the four UI numbers; `pnpm call devdigest_get_blast_radius '{"repo":"<owner/name>","pr":<n>}'` returns the same `stats` and the same symbol order. Append findings to `client/INSIGHTS.md` and `mcp-server/insights/INSIGHTS.md` (append-only).
  - **Module:** client + mcp-server · **Type:** ui
  - **Skills to use:** engineering-insights, react-testing-library
  - **Owned paths:** `client/specs/blast-radius.md`, `client/specs/README.md`, `client/INSIGHTS.md`, `mcp-server/insights/INSIGHTS.md`
  - **Depends-on:** T-A4, T-A5, T-B5, T-B6 · **Risk:** low
  - **Known gotchas:** Open the PR page before calling the route from scripts/MCP — `pr_files` is filled by `GET /pulls/:id` (server INSIGHTS). Never run two `next dev` from the same `client/` folder (client INSIGHTS 2026-12-04).
  - **Acceptance:** the five observations above recorded in the spec's "Verified" section with the PR number and numbers seen; `cd server && pnpm test`, `cd client && pnpm test && pnpm typecheck`, `cd mcp-server && pnpm typecheck` all green.

## Testing strategy
- server (hermetic): `cd server && pnpm vitest run contracts blast-map blast-route repo-intel` then `pnpm test && pnpm typecheck`.
- server (Postgres): `cd server && pnpm vitest run blast.it` (Docker running).
- client: `cd client && pnpm vitest run BlastRadius && pnpm test && pnpm typecheck && pnpm build`.
- mcp-server: `cd mcp-server && pnpm typecheck`; smoke `pnpm call devdigest_get_blast_radius '{"repo":"owner/name","pr":N}'`.
- Manual acceptance (R4, R5, R7, R8): T-B7.

## Risks & mitigations
- Facade fix (T-A2) touches a shared read used by prompts/other features → change limited to `tryPersistentBlast`; existing `repo-intel*` tests must stay green.
- `BFS_DEPTH` is not applied by blast (callers are direct references; BFS is used by `getCriticalPaths`) → the server sends it in `limits` for honesty, the UI does not claim transitive depth. Transitive (depth-2) callers are OUT OF SCOPE; flag to the mentor if required.
- Degraded ripgrep path always reports `reason: 'no_data'` (even when the flag is off) → shown as-is; improving facade reasons is out of scope.
- Same symbol name declared in several changed files → grouped under one `downstream` entry (facade's `viaSymbol` is a name) → documented; `file` = first declaration.
- Cross-module import `blast → repo-intel` barrel → acceptable (documented facade barrel); no `pipeline/**` / repository imports.
- Re-sync is an async job (202) → bounded polling (D10) instead of a single refetch that would show stale data.

## Red-flags check
- [x] Every requirement maps to a task (R1 B4/B5 · R2 A3/B4 · R3 A3/B4 · R4 B7 · R5 B3/B4/B7 · R6 A3/B4 · R7 A3(D5)/B6/B7 · R8 A4/B7 · R9 A1/A4 · R10 A3 · R11 A4 · R12 A2/A3 · R13 A3/A4/B3 · R14 A3/B4 · R15 B6 · R16–R18 B4/A3 · R19 B4 · R20 B1/B4 · R21 A5/B7)
- [x] Dependencies form a DAG (no cycles)
- [x] Concurrent tasks have non-overlapping Owned paths (slice A and slice B share no file; B7 runs last)
- [x] Every Acceptance is measurable
- [x] Shared contract edit is additive and explicitly called out (both copies, identical)
