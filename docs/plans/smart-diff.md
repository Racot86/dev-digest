# Development Plan: Smart Diff (L03 homework)

## Overview
On the PR page, tab **Files changed**, files are grouped by role in the fixed order
`core → tests → wiring → docs → boilerplate` and the findings of the latest review are shown
inside the diff (line marker, comment card, file dot, group counter). Grouping is a pure,
deterministic path classifier on the server exposed through `GET /pulls/:id/smart-diff`
(body = the existing `SmartDiff` contract); there is no model call, no migration and no new
dependency.

## Requirements
P1 (must)
- R1: Files changed shows role groups in the order core → tests → wiring → docs → boilerplate; each header has the role label and "N files".
- R2: A lock file lands in `boilerplate`; `docs` and `boilerplate` groups are collapsed on open; files in other groups keep the existing `AUTO_EXPAND_MAX_LINES` rule.
- R3: After Run review a group header shows dot + number = count of FILES in the group that have findings, placed right before "N files".
- R4: A file card with findings shows a dot (no number) next to the path, visually distinct from the GitHub-comment counter.
- R5: In an expanded file a finding comment (severity, title, rationale, suggestion) is rendered under the finding's line.
- R6: A "Smart order / Original order" toggle switches to GitHub order and back.

P2
- R7: Patterns and role order live in ONE constants file; a table-driven unit test covers path → role incl. the three contested cases.
- R8: The route response validates against `SmartDiff`; `SmartDiffRole` has five values in BOTH `brief.ts` copies, which stay identical.
- R9: No model call; grouping works before the first review exists.
- R10: The finding's code line has a coloured left bar and a right-side label (CRITICAL → "blocker", WARNING → "warning", SUGGESTION → "suggestion").
- R11: Accept / Dismiss inside the comment work and change the finding state.
- R12: A finding whose line is not in the patch is shown in a separate block at the end of the file (never lost).
- R13: Finding comments are hidden/shown by the same toggle that hides GitHub comments.

P3
- R14: Group header is sticky on scroll.
- R15: A finding comment collapses to one line.
- R16: Before any review: an explicit "review not run yet" state instead of zero counters.
- R17: Counters and indicators update after Run review without a page reload.
- R18: Every label comes from `client/messages/en/prReview.json` → `smartDiff`.

Delivery
- R19: Hermetic server route test, client unit tests (grouping/anchoring helpers, FileCard indicator), specs in `server/specs/` and `client/specs/`, docs index updates.

## Key decisions (state them in the specs, T12/T13)
- D1 **"Latest review" = the latest review of EACH agent** (`kind = 'review'`), exactly the PR-list rule: reuse `pickLatestReviews` from `server/src/modules/pulls/aggregates.ts`. Accepted and dismissed findings still count (triage state is shown, not filtered).
- D2 **Own server module** `server/src/modules/smart-diff/` (AGENTS.md: new feature = new module). `classifyFile` and `buildSmartDiff` are pure and import nothing from Fastify/Drizzle, so they are reusable later as a prompt-assembly filter.
- D3 **Globs are read literally.** Patterns written with `**/` match at any depth; patterns written without it (`dist/**`, `build/**`, `e2e/**`, `docs/**`, `.github/**`, `.claude/**`) are anchored at the repo root. Basename patterns (`*.lock`, `index.ts`, `*.config.*`, `README*`, `.env*`, …) match the last path segment at any depth. Matching is case-sensitive. No glob library is added: the rule table is hand-written predicates/regexes.
- D4 The server ALWAYS returns all five groups in fixed order (`files: []` when empty). The client renders only non-empty groups (a 2-file PR does not show three empty headers).
- D5 **Sources on the client:** grouping, order and the group counter come from the route (`finding_lines.length > 0`); comment bodies and the file dot come from `usePrReviews(prId)` filtered by the same D1 rule in a pure helper. Both queries are invalidated together.
- D6 A finding is anchored at `RIGHT:${start_line}` only (a multi-line finding marks its first line). A finding whose `file` is not among the PR files is not in the route response and stays visible on the Agent runs tab only.
- D7 **One visibility toggle, derived default.** `showComments = userChoice ?? (findingCount > 0)`: diffs with findings open with comments visible (R5), diffs without keep today's "hidden by default". The toggle hides finding cards and the unanchored block; the line marker (bar + label) and the dots stay.
- D8 Counter visibility: no review yet → no counters at all, one "review not run yet" notice (R16); review exists → a group shows the counter only when it is > 0.
- D9 The order toggle is local React state (default Smart), not a URL param.
- D10 Layering: `client/src/components/diff-viewer/` is shared and must not import a route-local component. `FindingCard` is injected by `DiffTab` through a `renderFinding` callback.
- D11 If the route fails, is loading, or does not cover every path of `pr.files`, the tab renders the flat original order. Files are never dropped.

## Affected modules & contracts
- server — new module `smart-diff` (constants, classifier, builder, repository, routes); one line in `modules/index.ts`; tests; spec + README.
- client — shared `diff-viewer` gains findings support; `DiffTab` gains grouping, order toggle, findings wiring; new `SmartDiffGroup` component; `useSmartDiff` hook; strings.
- reviewer-core, e2e — no change (`e2e/specs/05-pr-diff.flow.json` must still pass: `src/config.ts` is `core`, expanded).
- Contracts: **EDIT of an existing shared contract (explicit callout)** — `SmartDiffRole` in `server/src/vendor/shared/contracts/brief.ts` AND `client/src/vendor/shared/contracts/brief.ts` goes from `['core','wiring','boilerplate']` to `['core','tests','wiring','docs','boilerplate']`. Additive (old payloads still parse); nothing consumes the enum today. No new contract file; `SmartDiffResponse` already exists in `review-api.ts`.

## Architecture changes
- `server/src/modules/smart-diff/constants.ts` — domain: `SMART_DIFF_ROLE_ORDER` + ordered `ROLE_RULES` table (single source for patterns and order).
- `server/src/modules/smart-diff/classify.ts` — domain: `classifyFile(path: string): SmartDiffRole` (first matching rule wins, fallback `core`).
- `server/src/modules/smart-diff/build.ts` — application: `buildSmartDiff(files, findings): SmartDiff` (pure).
- `server/src/modules/smart-diff/repository.ts` — infrastructure: `loadSmartDiffInputs(db, workspaceId, prId)` (Drizzle; workspace-scoped; applies `pickLatestReviews`).
- `server/src/modules/smart-diff/routes.ts` — presentation: `createSmartDiffRoutes(deps?)` factory, default export `createSmartDiffRoutes()`; `GET /pulls/:id/smart-diff` with `schema: { params: IdParams, response: { 200: SmartDiff } }`.
- `server/src/modules/index.ts` — register `smartDiff`.
- `client/src/components/diff-viewer/findings.ts` — pure anchoring helpers + `DiffFindingApi` type (client component boundary unchanged: all diff-viewer components are already `"use client"`).
- `client/src/components/diff-viewer/{CodeLine,FileCard,DiffViewer}` — optional `findings?: DiffFindingApi` prop threaded down; new `UnanchoredFindings/`.
- `client/src/app/repos/[repoId]/pulls/[number]/_components/SmartDiffGroup/` — new route-local component.
- `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/` — helpers/constants/styles/OrderToggle + integration.
- `client/src/lib/hooks/reviews.ts` — `useSmartDiff(prId)` (key `["smart-diff", prId]`) + invalidation.

```mermaid
flowchart LR
  T1[T1 contracts] --> T3[T3 classifier] --> T4[T4 builder] --> T5[T5 route]
  T1 --> T8[T8 useSmartDiff hook]
  T1 --> T9[T9 grouping helpers]
  T2[T2 strings] --> T7[T7 diff-viewer render]
  T6[T6 anchoring helpers] --> T7
  T2 --> T10[T10 SmartDiffGroup]
  T7 --> T10
  T9 --> T10
  T5 --> T11[T11 DiffTab integration]
  T7 --> T11
  T8 --> T11
  T9 --> T11
  T10 --> T11
  T5 --> T12[T12 server spec/docs]
  T11 --> T13[T13 client spec/docs]
  T11 --> T14[T14 verify + insights]
  T12 --> T14
  T13 --> T14
```

## Phased tasks

### Phase 1 — Contracts, strings, pure helpers (T1, T2, T6 run concurrently)

- **T1 — Extend `SmartDiffRole` in both vendored copies**
  - **Action:** In both `brief.ts` files change the enum to `z.enum(['core', 'tests', 'wiring', 'docs', 'boilerplate'])` (this order). Touch nothing else in the files. Add one case to `server/test/contracts.test.ts` next to `SmartDiff (data.jsx DIFF)` that parses a five-group payload (one group per role, in order) and rejects an unknown role.
  - **Module:** server + client
  - **Type:** core
  - **Skills to use:** zod, typescript-expert
  - **Owned paths:** `server/src/vendor/shared/contracts/brief.ts`, `client/src/vendor/shared/contracts/brief.ts`, `server/test/contracts.test.ts`
  - **Depends-on:** none
  - **Risk:** low
  - **Known gotchas:** The two copies are hand-maintained and not auto-synced (server INSIGHTS 2026-06-14); `*/src/vendor/**` is "change deliberately" — this is the deliberate change. A contract change can break the inline fixture in `contracts.test.ts` (server INSIGHTS) — here it is additive, the old fixture stays valid.
  - **Acceptance:** `diff server/src/vendor/shared/contracts/brief.ts client/src/vendor/shared/contracts/brief.ts` prints nothing; `cd server && pnpm vitest run contracts` green; `pnpm typecheck` green in `server/` and `client/`.

- **T2 — Strings in `prReview.json` → `smartDiff`**
  - **Action:** Keep the existing keys; add: `testsLabel` "Tests", `docsLabel` "Docs", `coreDesc`, `testsDesc`, `wiringDesc`, `docsDesc`, `boilerplateDesc` (one short phrase each, e.g. "Logic that changes behaviour" / "Tests and fixtures" / "Barrels, config, CI" / "Documentation" / "Lock files, generated, snapshots"), `smartOrder` "Smart order", `originalOrder` "Original order", `filesChanged` "Files changed · {count} files", `filesWithFindings` "{count} files with findings" (aria-label/title of the group counter), `fileHasFindings` "Has review findings" (aria-label/title of the file dot), `lineBlocker` "blocker", `lineWarning` "warning", `lineSuggestion` "suggestion", `unanchoredTitle` "{count} finding(s) on lines outside this diff", `noReviewYet` "Review not run yet", `showComments` "Show comments ({count})", `hideComments` "Hide comments ({count})".
  - **Module:** client
  - **Type:** ui
  - **Skills to use:** frontend-architecture
  - **Owned paths:** `client/messages/en/prReview.json`
  - **Depends-on:** none
  - **Risk:** low
  - **Known gotchas:** Only the `en` locale exists; a missing key renders the raw key, not an error (client INSIGHTS 2026-06-14) — key names here are the contract for T7/T10/T11, do not rename.
  - **Acceptance:** `node -e "const m=require('./client/messages/en/prReview.json').smartDiff; for (const k of ['testsLabel','docsLabel','coreDesc','testsDesc','wiringDesc','docsDesc','boilerplateDesc','smartOrder','originalOrder','filesChanged','filesWithFindings','fileHasFindings','lineBlocker','lineWarning','lineSuggestion','unanchoredTitle','noReviewYet','showComments','hideComments','coreLabel','wiringLabel','boilerplateLabel','filesCount']) if(!m[k]) throw new Error(k)"` exits 0 (run from repo root).

- **T6 — Pure finding-anchoring helpers for the diff viewer**
  - **Action:** Create `findings.ts` exporting: `interface DiffFindingApi { findings: FindingRecord[]; showFindings: boolean; renderFinding: (f: FindingRecord) => React.ReactNode }`; `findingKey(f)` → `lineKey("RIGHT", f.start_line)` (reuse `lineKey` from `comments.ts`); `findingsForFile(findings, path)`; `partitionFindings(fileFindings, renderedKeys)` → `{ matched: Map<string, FindingRecord[]>; unanchored: FindingRecord[] }` (mirror of `partitionThreads`); `topSeverity(findings)` → the highest of CRITICAL > WARNING > SUGGESTION (for the line marker when several findings share a line); `LINE_LABEL_KEY: Record<Severity, "lineBlocker" | "lineWarning" | "lineSuggestion">`. Write `findings.test.ts` first: anchors to an `add` and a `ctx` line by new line number; does NOT anchor to a `del` line with the same number; line outside the patch → `unanchored`; `patch: null` (no rendered keys) → all `unanchored`; two findings on one line → both matched, `topSeverity` picks CRITICAL; other file's findings excluded.
  - **Module:** client
  - **Type:** ui
  - **Skills to use:** typescript-expert, react-best-practices, react-testing-library
  - **Owned paths:** `client/src/components/diff-viewer/findings.ts`, `client/src/components/diff-viewer/findings.test.ts`
  - **Depends-on:** none
  - **Risk:** low
  - **Known gotchas:** `import type` only from `@devdigest/shared` — a runtime import passes test + typecheck but breaks the Next build (client INSIGHTS 2026-11-28). Do not iterate `SEV` keys (4 levels incl. INFO); type the severity map against the contract `Severity` with `satisfies` and only look colours up in `SEV` (client INSIGHTS 2026-11-28).
  - **Acceptance:** `cd client && pnpm vitest run diff-viewer/findings` green with the six cases above; `pnpm typecheck` green; file ≤ 200 lines.

### Phase 2 — Server (sequential T3 → T4 → T5; runs alongside Phase 3)

- **T3 — `classifyFile` + rule table (test first)**
  - **Action:** Write `server/test/smart-diff-classify.test.ts` FIRST as an `it.each` table, then implement. `constants.ts`: `SMART_DIFF_ROLE_ORDER = ['core','tests','wiring','docs','boilerplate'] as const satisfies readonly SmartDiffRole[]` (+ compile-time exhaustiveness check) and `ROLE_RULES`, an ordered array `{ role, patterns }` evaluated top to bottom, each pattern carrying its source glob as a comment: (1) boilerplate — `*.lock`, `pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `dist/**`, `build/**`, `**/__snapshots__/**`, `*.snap`, `*.generated.*`, `*.min.js`; (2) tests — `**/*.test.ts(x)`, `**/*.it.test.ts`, `**/*.spec.ts`, `**/test/**`, `**/tests/**`, `**/__tests__/**`, `e2e/**`; (3) wiring — basename `index.ts`/`index.js`, `*.config.*`, `tsconfig*.json`, `.eslintrc*`, `.env*`, `docker-compose*.yml`, `.github/**`, `.claude/**`; (4) docs — `**/*.md`, `docs/**`, `README*`, `CHANGELOG*`, `LICENSE`; (5) fallback `core`. `classify.ts`: `classifyFile(path)` normalises `\` → `/` and a leading `./`, then returns the first matching role. Apply decision D3. Mandatory table rows: `pnpm-lock.yaml`, `client/package-lock.json`, `yarn.lock`, `Cargo.lock`, `dist/app.js`, `build/x.js`, `a/b.generated.ts`, `vendor/lib.min.js` → boilerplate; `__tests__/__snapshots__/x.snap` → boilerplate (contested 1); `server/test/routes-smoke.test.ts`, `client/src/a/B.test.tsx`, `server/test/x.it.test.ts`, `src/a.spec.ts`, `server/test/helpers/index.ts`, `src/__tests__/a.ts`, `e2e/specs/05-pr-diff.flow.json` → tests; `e2e/README.md` → tests (contested 3 — add a comment in the test: conscious default, `e2e/**` wins over `*.md` by rule order); `server/src/modules/index.ts`, `vitest.config.ts`, `client/tsconfig.json`, `.eslintrc.cjs`, `server/.env.example`, `docker-compose.yml`, `.github/workflows/ci.yml` → wiring; `.claude/skills/security/SKILL.md` → wiring (contested 2); `README.md`, `server/docs/x.md`, `docs/plans/smart-diff.md`, `CHANGELOG.md`, `LICENSE` → docs; `server/src/modules/pulls/routes.ts`, `client/src/components/diff-viewer/FileCard/FileCard.tsx`, `client/src/app/page/index.tsx`, `client/messages/en/prReview.json`, `src/build/compile.ts`, `server/dist/app.js` → core (the last two pin D3: root-anchored `build/`/`dist/`); plus `.\\src\\a.ts` → core (normalisation).
  - **Module:** server
  - **Type:** core
  - **Skills to use:** onion-architecture, typescript-expert, zod
  - **Owned paths:** `server/src/modules/smart-diff/constants.ts`, `server/src/modules/smart-diff/classify.ts`, `server/test/smart-diff-classify.test.ts`
  - **Depends-on:** T1
  - **Risk:** medium (pattern semantics)
  - **Known gotchas:** Server is ESM — relative imports carry `.js`. No new dependency (no minimatch/picomatch; lockfiles are off-limits). Tests named `*.it.test.ts` need Postgres — this one must NOT use that suffix. `classify.ts`/`constants.ts` may import only the `SmartDiffRole` type from `@devdigest/shared` (domain layer, nothing from Fastify/Drizzle/`db`).
  - **Acceptance:** `cd server && pnpm vitest run smart-diff-classify` green with every row above (≥ 35 rows, 3 contested rows named as such); `grep -rn "lock\|__snapshots__\|\.md" server/src/modules/smart-diff --include=*.ts -l` lists only `constants.ts`; `grep -n "fastify\|drizzle\|db/" server/src/modules/smart-diff/classify.ts server/src/modules/smart-diff/constants.ts` prints nothing; `pnpm typecheck` green.

- **T4 — `buildSmartDiff` (pure builder)**
  - **Action:** `build.ts` exports `interface SmartDiffFileInput { path; additions; deletions }`, `interface SmartDiffFindingInput { file: string; start_line: number }` and `buildSmartDiff(files, findings): SmartDiff`: one group per role in `SMART_DIFF_ROLE_ORDER` (all five, empty `files: []` allowed — D4); files keep their input order inside a group; `finding_lines` = sorted unique `start_line`s of the findings whose `file === path`; findings for a path not in `files` are ignored (D6); `pseudocode_summary` omitted; `split_suggestion = { too_big: false, total_lines: Σ(additions + deletions), proposed_splits: [] }`. Tests in `server/test/smart-diff-build.test.ts`: fixed group order regardless of input order; no findings → every `finding_lines` is `[]` (R9); duplicates/unsorted lines → sorted unique; finding for an unknown file ignored; `total_lines` sum; lock file ends in `boilerplate`; empty `files` → five empty groups, `total_lines: 0`; every result passes `SmartDiff.parse`.
  - **Module:** server
  - **Type:** core
  - **Skills to use:** onion-architecture, typescript-expert, zod
  - **Owned paths:** `server/src/modules/smart-diff/build.ts`, `server/test/smart-diff-build.test.ts`
  - **Depends-on:** T3
  - **Risk:** low
  - **Known gotchas:** ESM `.js` import suffix. Keep it pure (no `db`, no container) so it stays hermetic and reusable.
  - **Acceptance:** `cd server && pnpm vitest run smart-diff-build` green with the eight cases; `pnpm typecheck` green.

- **T5 — Repository, route, registration, route tests**
  - **Action:** `repository.ts`: `loadSmartDiffInputs(db, workspaceId, prId): Promise<{ files: SmartDiffFileInput[]; findings: SmartDiffFindingInput[] } | null>` — select the PR with `and(eq(workspaceId), eq(id))` (null when absent); select `pr_files` by `prId` ordered by `path`; select reviews `{id, prId, agentId, score, createdAt}` with `workspaceId`, `prId`, `kind = 'review'`; `pickLatestReviews(rows).prByReviewId` keys → `inArray` findings query (skipped when empty) → `{ file, start_line: startLine }`. `routes.ts`: `export type SmartDiffLoader = typeof loadSmartDiffInputs`; `export function createSmartDiffRoutes(deps: { loadInputs?: SmartDiffLoader } = {}): FastifyPluginAsync`; handler: `getContext` → `loadInputs(container.db, workspaceId, req.params.id)` → `NotFoundError('Pull request not found')` on null → `buildSmartDiff`. Route options `{ schema: { params: IdParams, response: { 200: SmartDiff } } }`. `export default createSmartDiffRoutes()`. Register in `modules/index.ts` (`import smartDiff from './smart-diff/routes.js'` + entry). Hermetic `server/test/smart-diff-route.test.ts`: bare `Fastify()` + `validatorCompiler`/`serializerCompiler`, `app.decorate('container', { db: {}, auth: { currentUser: async () => ({ id: 'u' }), currentWorkspace: async () => ({ id: 'ws' }) } } as unknown as Container)`, register `createSmartDiffRoutes({ loadInputs: fake })`; cases: (a) files + no findings → 200, five groups in order, `SmartDiff.parse(res.json())` passes, all `finding_lines` empty; (b) with findings → the right file carries the lines; (c) loader receives `'ws'` and the path id; (d) loader returns null → 404; (e) non-uuid id → validation error status (400 on the bare app). Docker-gated `server/test/smart-diff.it.test.ts` (pattern of `pulls-comments.it.test.ts`): seed repo + PR + `pr_files` + two reviews of one agent (old with finding line 5, new with line 9) + one review of a second agent (line 3) → response has lines `[3, 9]` only, `pnpm-lock.yaml` in `boilerplate`; a PR id from another workspace → 404 with the app error envelope.
  - **Module:** server
  - **Type:** backend
  - **Skills to use:** fastify-best-practices, onion-architecture, drizzle-orm-patterns, zod, security, typescript-expert
  - **Owned paths:** `server/src/modules/smart-diff/repository.ts`, `server/src/modules/smart-diff/routes.ts`, `server/src/modules/index.ts`, `server/test/smart-diff-route.test.ts`, `server/test/smart-diff.it.test.ts`
  - **Depends-on:** T4
  - **Risk:** medium
  - **Known gotchas:** `pr_files` rows exist only after `GET /pulls/:id` ran for that PR (server INSIGHTS 2026-11-28) — an empty file list is a valid 200, not an error; the `.it` test must insert `pr_files` itself. `GET /pulls/:id` rewrites `pr_files` with delete + insert outside a transaction, so a concurrent read can see zero files — do not "fix" it here (see Risks; client handles it via D11). Every query that reaches a PR must carry `workspaceId` (multi-tenancy rule). Do not import from `reviews/` internals beyond what `pulls/aggregates.ts` already exposes; `pickLatestReviews` is the single definition of "latest". No `rateLimit` override needed. Do not touch `src/db/migrations/**` — no schema change.
  - **Acceptance:** `cd server && pnpm vitest run smart-diff-route` green (5 cases, no Docker); `pnpm vitest run smart-diff.it` green with Docker (skipped without); `pnpm test` and `pnpm typecheck` green; `grep -rn "llm\|LLMProvider" server/src/modules/smart-diff` prints nothing (R9); with the stack up, `curl -s localhost:3001/pulls/<seeded-pr-id>/smart-diff | jq '.groups | map(.role)'` → `["core","tests","wiring","docs","boilerplate"]`.

### Phase 3 — Client building blocks (T7, T8, T9 concurrently; T10 after T7 and T9)

- **T7 — Diff viewer renders findings (marker, comment, dot, unanchored block)**
  - **Action:** Thread an optional `findings?: DiffFindingApi` prop `DiffViewer → FileCard → CodeLine` (viewer behaves exactly as today when it is absent). `FileCard`: `fileFindings = findingsForFile(...)`; reuse the already computed rendered-keys set for `partitionFindings`; header gets a severity-neutral accent dot (8px, `data-testid="file-finding-dot"`, `title`/`aria-label` = `smartDiff.fileHasFindings`) placed right after the path and before the +/- stat, shown when `fileFindings.length > 0` regardless of the toggle; the existing `MessageSquare` + number counter is unchanged; after the lines render `<UnanchoredFindings>` when `showFindings` and there are unanchored findings (also when `lines.length === 0`). `CodeLine`: new prop `findings: FindingRecord[]`; when non-empty the row gets `boxShadow: inset 3px 0 0 <SEV[top].c>` (not a border — keeps the gutter width) and a right-aligned label (`smartDiff[LINE_LABEL_KEY[top]]`, colour `SEV[top].c`, `data-testid="finding-line-label"`); under the row, when `showFindings`, render each `renderFinding(f)` inside the existing `cs.thread` rail, before GitHub threads. New `UnanchoredFindings/` (`UnanchoredFindings.tsx`, `index.ts`): title `smartDiff.unanchoredTitle` + the cards, styled like `cs.outdatedWrap`. Export `DiffFindingApi` from `index.ts`. New style helpers go to `styles.ts`. Tests in `FileCard/FileCard.test.tsx` (render inside `NextIntlClientProvider` with real `prReview.json` + `shell.json`, `renderFinding` = a stub `<div>{f.title}</div>`): dot present with findings / absent without / absent when `findings` prop is undefined; dot and comment counter coexist and are different elements; finding title appears directly after the row of its line; line label text "blocker" for CRITICAL, "warning", "suggestion"; `showFindings: false` hides cards and the unanchored block but keeps label + dot; out-of-patch finding listed in the unanchored block; `patch: null` file shows the unanchored block.
  - **Module:** client
  - **Type:** ui
  - **Skills to use:** react-best-practices, frontend-architecture, react-testing-library, typescript-expert
  - **Owned paths:** `client/src/components/diff-viewer/CodeLine/CodeLine.tsx`, `client/src/components/diff-viewer/FileCard/FileCard.tsx`, `client/src/components/diff-viewer/FileCard/FileCard.test.tsx`, `client/src/components/diff-viewer/DiffViewer/DiffViewer.tsx`, `client/src/components/diff-viewer/UnanchoredFindings/UnanchoredFindings.tsx`, `client/src/components/diff-viewer/UnanchoredFindings/index.ts`, `client/src/components/diff-viewer/styles.ts`, `client/src/components/diff-viewer/index.ts`
  - **Depends-on:** T2, T6
  - **Risk:** medium
  - **Known gotchas:** D10 — nothing under `src/components/diff-viewer/` may import from `src/app/**`. Mixing a border shorthand with a per-side longhand that changes between renders triggers a React warning (client INSIGHTS 2026-11-28) — use `boxShadow` or longhands only. Verify icon names in `client/src/vendor/ui/icons.tsx`; a wrong name renders nothing silently (client INSIGHTS 2026-06-18) — the dot is a plain `span`, no icon needed. `vitest run "src/app/[...]"` matches nothing because of brackets — filter by file name. `FileCard.tsx` is 96 lines today; keep every file ≤ ~200 lines; if extra helpers are needed put them in `styles.ts` or another file inside your owned paths, not in T6's `findings.ts`.
  - **Acceptance:** `cd client && pnpm vitest run FileCard` green with the seven cases; `pnpm typecheck` green; `grep -rn "from \"@/app\|app/repos" client/src/components/diff-viewer` prints nothing; `wc -l` of each owned file ≤ 200.

- **T8 — `useSmartDiff` hook + cache invalidation**
  - **Action:** In `reviews.ts` add `useSmartDiff(prId)` → `useQuery({ queryKey: ["smart-diff", prId], queryFn: () => api.get<SmartDiffResponse>(`/pulls/${prId}/smart-diff`), enabled: !!prId })` (`import type { SmartDiffResponse }`). Add `qc.invalidateQueries({ queryKey: ["smart-diff", prId] })` next to every existing `["reviews", prId]` invalidation whose mutation changes which findings exist: `useRunReview`, `useDeleteRun`, `useDeleteReview`. Not in `useFindingAction` (accept/dismiss does not change `finding_lines` — D1).
  - **Module:** client
  - **Type:** ui
  - **Skills to use:** react-best-practices, typescript-expert
  - **Owned paths:** `client/src/lib/hooks/reviews.ts`
  - **Depends-on:** T1
  - **Risk:** low
  - **Known gotchas:** All API access goes through `src/lib/api.ts`. Default `staleTime` is 30 s (`client/src/lib/providers.tsx`), so a stale smart-diff would be served on tab switch unless invalidated — T11 adds the SSE-path invalidation in `page.tsx`.
  - **Acceptance:** `cd client && pnpm typecheck` green; `grep -c '"smart-diff"' client/src/lib/hooks/reviews.ts` → 4.

- **T9 — Grouping / latest-findings helpers (pure)**
  - **Action:** In `DiffTab/` add `helpers.ts`: `latestReviewFindings(reviews: ReviewRecord[]): FindingRecord[]` (only `kind === "review"`; newest `created_at` per `agent_id`, `null` agents grouped together, tie-break on `id` descending — the mirror of `pickLatestReviews`); `hasReview(reviews)`; `groupFiles(prFiles: PrFile[], smartDiff: SmartDiff | undefined): DiffGroupView[] | null` where `DiffGroupView = { role; files: PrFile[]; filesWithFindings: number }` — maps each group's paths to the `PrFile` objects of `pr.files` (the patch source), orders files inside a group by their index in `prFiles`, drops empty groups (D4), computes `filesWithFindings` from `finding_lines.length > 0`, and returns `null` when `smartDiff` is undefined or the union of group paths does not equal the set of `prFiles` paths (D11). `constants.ts`: `ROLE_LABEL_KEY` and `ROLE_DESC_KEY` (`Record<SmartDiffRole, …>` typed with `satisfies`, so a sixth role fails typecheck) and `COLLAPSED_BY_DEFAULT: ReadonlySet<SmartDiffRole>` = docs, boilerplate. `helpers.test.ts`: re-run by the same agent replaces its older findings; second agent's findings kept; `summary` reviews ignored; same-timestamp tie is order-independent; group order preserved from the response; empty groups dropped; `filesWithFindings` counts files, not lines (a file with 3 lines counts once); incomplete coverage → `null`; undefined → `null`; in-group order follows `prFiles`.
  - **Module:** client
  - **Type:** ui
  - **Skills to use:** typescript-expert, frontend-architecture, react-testing-library
  - **Owned paths:** `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/helpers.ts`, `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/constants.ts`, `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/helpers.test.ts`
  - **Depends-on:** T1
  - **Risk:** low
  - **Known gotchas:** `import type` only from `@devdigest/shared`; runtime literals stay local with `satisfies` + exhaustiveness (client INSIGHTS 2026-11-28). Filter vitest by file name, not by bracketed path: `pnpm vitest run DiffTab/helpers` may not match — use `pnpm vitest run -t "groupFiles"` or a unique `describe` name.
  - **Acceptance:** `cd client && pnpm vitest run -t "smart diff helpers"` (the `describe` name) green with the ten cases; `pnpm typecheck` green.

- **T10 — `SmartDiffGroup` component**
  - **Action:** New route-local component. Props: `group: DiffGroupView`, `reviewed: boolean`, `stickyTop: number`, `commenting?: DiffCommentApi`, `findings?: DiffFindingApi`. Header is a `button` (`aria-expanded`): chevron, role label (`ROLE_LABEL_KEY`), short description (`ROLE_DESC_KEY`, muted), spacer, then — only when `reviewed && group.filesWithFindings > 0` (D8) — dot + number (`data-testid="group-finding-count"`, `title`/`aria-label` = `smartDiff.filesWithFindings`), immediately followed by `smartDiff.filesCount`. Initial `open = !COLLAPSED_BY_DEFAULT.has(group.role)`. Header style: `position: sticky; top: stickyTop; zIndex: 2; background: var(--bg-primary)` (opaque). Body (when open): `<DiffViewer files={group.files} commenting={commenting} findings={findings} />`. Files: `SmartDiffGroup.tsx`, `styles.ts`, `index.ts`, `SmartDiffGroup.test.tsx`. Tests: label + "2 files" rendered; docs and boilerplate start collapsed (file path not in the DOM), core/tests/wiring start open; click toggles; counter hidden when `reviewed` is false; hidden when the count is 0; shown as "2" for two files with findings and precedes the files-count node in DOM order.
  - **Module:** client
  - **Type:** ui
  - **Skills to use:** react-best-practices, frontend-architecture, react-testing-library
  - **Owned paths:** `client/src/app/repos/[repoId]/pulls/[number]/_components/SmartDiffGroup/SmartDiffGroup.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/_components/SmartDiffGroup/styles.ts`, `client/src/app/repos/[repoId]/pulls/[number]/_components/SmartDiffGroup/index.ts`, `client/src/app/repos/[repoId]/pulls/[number]/_components/SmartDiffGroup/SmartDiffGroup.test.tsx`
  - **Depends-on:** T2, T7, T9
  - **Risk:** medium (sticky)
  - **Known gotchas:** `PrDetailHeader` is itself `position: sticky; top: 0; zIndex: 5` with a variable height (stale banner) — the group header must stick BELOW it, hence the `stickyTop` prop; keep its z-index under 5 and above the diff "+" button (1). Sticky breaks under an ancestor with `overflow: hidden` — the group wrapper must not set it (`FileCard` has it, but the header is outside the cards). Component tests render inside `NextIntlClientProvider` with the real `messages/en/*.json` (client INSIGHTS 2026-11-28) — `DiffViewer` needs the `shell` namespace too. Imports `ROLE_*`/`COLLAPSED_BY_DEFAULT`/`DiffGroupView` from `../DiffTab/constants` and `../DiffTab/helpers` (read-only).
  - **Acceptance:** `cd client && pnpm vitest run SmartDiffGroup` green with the six cases; `pnpm typecheck` green; no hard-coded English string in `SmartDiffGroup.tsx` (`grep -n '>[A-Z][a-z]' …/SmartDiffGroup.tsx` prints nothing).

### Phase 4 — Integration

- **T11 — `DiffTab` integration: groups, order toggle, findings, empty state**
  - **Action:** `DiffTab.tsx`: call `usePrReviews(prId)` (same cache key as the page), `useSmartDiff(prId)`, `useFindingAction()`. `findings = latestReviewFindings(reviews ?? [])`, `reviewed = hasReview(reviews ?? [])`, `groups = groupFiles(files, smartDiff)`. State: `order: "smart" | "original"` (default smart), `userShow: boolean | null` (default null); `showComments = userShow ?? findings.length > 0` (D7); posting a GitHub comment still forces `true`. Build `DiffFindingApi { findings, showFindings: showComments, renderFinding: (f) => <FindingCard key={f.id} f={f} compact defaultExpanded pending={action.isPending && action.variables?.findingId === f.id} onAction={(a) => action.mutate({ findingId: f.id, action: a, prId })} repoFullName headSha /> }`. Header: `SectionLabel` text from `smartDiff.filesChanged`; right side = `OrderToggle` + (when `!reviewed`) a muted `smartDiff.noReviewYet` note (R16) + the show/hide button when `commentCount + findings.length > 0`, labels from `smartDiff.showComments` / `hideComments` with the summed count. Body: `order === "smart" && groups` → `groups.map(g => <SmartDiffGroup key={g.role} … />)`; otherwise the flat `<DiffViewer files={files} commenting findings />` (findings stay visible in Original order). `OrderToggle.tsx` (sibling file, precedent `FindingsPanel/SeverityCounters.tsx`): two `Button`s from `@devdigest/ui` with `active`, `aria-pressed`, labels `smartOrder`/`originalOrder`. `styles.ts` for layout. Sticky offset: add `data-sticky-header` to the root of `PrDetailHeader.tsx` (one attribute, nothing else) and in `DiffTab` measure its height with a `ResizeObserver` in an effect (`stickyTop`, default 0). `FindingCard.tsx`: add optional `compact?: boolean` — when set, the meta row (file:line + confidence) is not rendered, so a collapsed card is one line (R15); default behaviour unchanged; extend `FindingCard.test.tsx` with one case. `page.tsx`: pass `repoFullName` and `headSha={pr.head_sha}` to `DiffTab`; in `onRunDone` also `qc.invalidateQueries({ queryKey: ["smart-diff", prId] })` (R17, SSE path). `DiffTab.test.tsx` (mock `@/lib/hooks/reviews` with `vi.mock`, real messages): groups render in response order; Original order shows a flat list in `files` order and Smart order restores groups; lock file under Boilerplate, collapsed; `noReviewYet` shown and no `group-finding-count` when reviews are empty; with a review: group count, file dot, finding title + rationale under the line; clicking Accept calls the mutation with `{ findingId, action: "accept", prId }`; toggle hides finding cards; `useSmartDiff` returning `undefined` → flat list still shows every file (D11).
  - **Module:** client
  - **Type:** ui
  - **Skills to use:** react-best-practices, next-best-practices, frontend-architecture, react-testing-library, typescript-expert
  - **Owned paths:** `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/OrderToggle.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/styles.ts`, `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.test.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/index.ts`, `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/FindingCard.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/FindingCard.test.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/_components/PrDetailHeader/PrDetailHeader.tsx`, `client/src/app/repos/[repoId]/pulls/[number]/page.tsx`
  - **Depends-on:** T5, T7, T8, T9, T10
  - **Risk:** medium
  - **Known gotchas:** Accept/dismiss invalidates `["reviews", prId]`, so anything derived from the `reviews` data refreshes with no extra wiring (client INSIGHTS 2026-11-28) — do not keep finding state in local state. Derive `showComments` during render, no `useEffect` syncing. The vendored `Toggle` has no accessible name (client INSIGHTS) — use labelled `Button`s for the order switch. Tests and typecheck were once green while the real build was broken by a runtime `@devdigest/shared` import (client INSIGHTS session note) — finish with a real-browser check. `DiffTab.tsx` must stay ≤ ~200 lines: move the header into `OrderToggle.tsx`/a small sibling if it grows. `FindingCard` styles use per-side border longhands only — keep it that way.
  - **Acceptance:** `cd client && pnpm vitest run DiffTab FindingCard` green (8 DiffTab cases + the compact case); `pnpm test` and `pnpm typecheck` green; `grep -n '"Hide comments"\|"Show comments"\|Files changed ·' client/src/app/repos/\[repoId\]/pulls/\[number\]/_components/DiffTab/DiffTab.tsx` prints nothing (R18); in the running app on a reviewed demo PR: five-role order, Docs/Boilerplate collapsed, group header stays under the PR header while scrolling, Run review from the header updates counter/dot without reload, Dismiss mutes the card.

### Phase 5 — Specs, docs, verification (T12 and T13 concurrently, then T14)

- **T12 — Server spec + docs index**
  - **Action:** Write `server/specs/smart-diff.md` (endpoint, response = `SmartDiff`, classification table with rule order, decisions D1–D4 and D6, the three contested cases, "no model call", the `pr_files` precondition, test list) and add its row to `server/specs/README.md` ("implemented (L03 homework)"). Add `/pulls/:id/smart-diff` to the module map in `server/README.md` (a `smart-diff` node next to `pulls`/`reviews`).
  - **Module:** server
  - **Type:** backend (docs)
  - **Skills to use:** mermaid-diagram, onion-architecture
  - **Owned paths:** `server/specs/smart-diff.md`, `server/specs/README.md`, `server/README.md`
  - **Depends-on:** T5
  - **Risk:** low
  - **Known gotchas:** Docs must describe what the code does — read `constants.ts` and the tests, do not copy this plan blindly.
  - **Acceptance:** `grep -n "smart-diff" server/specs/README.md server/README.md` returns a hit in each; the spec's pattern table matches `ROLE_RULES` row for row (manual diff against `server/src/modules/smart-diff/constants.ts`).

- **T13 — Client spec + docs index**
  - **Action:** Write `client/specs/smart-diff.md` (acceptance criteria R1–R18 as a checklist with the test that proves each, decisions D4, D5, D7–D11, data sources, component map) and add its row to `client/specs/README.md`. Add a "Files changed (Smart Diff)" section to `client/docs/review-surfaces.md` (which surface shows findings, data source, shared vs route-local components, the `renderFinding` injection).
  - **Module:** client
  - **Type:** ui (docs)
  - **Skills to use:** frontend-architecture, mermaid-diagram
  - **Owned paths:** `client/specs/smart-diff.md`, `client/specs/README.md`, `client/docs/review-surfaces.md`
  - **Depends-on:** T11
  - **Risk:** low
  - **Known gotchas:** none
  - **Acceptance:** `grep -n "smart-diff" client/specs/README.md` returns a hit; `grep -n -i "smart diff" client/docs/review-surfaces.md` returns a hit; every R1–R18 appears in the spec with a test or manual check next to it.

- **T14 — Full verification + insights**
  - **Action:** Run the whole test matrix (see Testing strategy), the e2e flow `05-pr-diff`, and the manual checklist in the browser against a seeded DB (before review: groups + "Review not run yet"; after Run review: counter, dot, marker, comment, Accept/Dismiss, unanchored block, toggle, Original order). Then run the `engineering-insights` skill and append substantial, file-grounded findings to `server/INSIGHTS.md` and `client/INSIGHTS.md` (append-only). Finish with `pr-self-review`.
  - **Module:** server + client
  - **Type:** core
  - **Skills to use:** engineering-insights, security, typescript-expert
  - **Owned paths:** `server/INSIGHTS.md`, `client/INSIGHTS.md`
  - **Depends-on:** T11, T12, T13
  - **Risk:** low
  - **Known gotchas:** A review triggered for a PR whose detail was never loaded "approves" an empty diff (server INSIGHTS 2026-11-28) — open the PR page before Run review. 500 on every route right after start = Postgres/Docker not running (server INSIGHTS 2026-11-29). INSIGHTS writes are append-only; nothing substantial → write nothing.
  - **Acceptance:** `cd server && pnpm test && pnpm typecheck` green; `cd client && pnpm test && pnpm typecheck && pnpm build` green; e2e `05-pr-diff.flow.json` passes; `git status --porcelain | grep -E "lock|migrations/"` prints nothing; `git diff --stat main -- '*/package.json'` is empty (no new dependency).

## Testing strategy
- **Server unit (hermetic):** `cd server && pnpm vitest run smart-diff-classify smart-diff-build smart-diff-route contracts` — classifier table (≥ 35 rows, three contested), builder (8 cases), route via a bare Fastify instance with an injected loader (5 cases, validates against `SmartDiff`).
- **Server integration (Docker-gated):** `cd server && pnpm vitest run smart-diff.it` — real queries, latest-per-agent rule, workspace scoping.
- **Client unit:** `cd client && pnpm vitest run diff-viewer/findings FileCard SmartDiffGroup DiffTab FindingCard` plus `pnpm vitest run -t "smart diff helpers"`.
- **Whole packages:** `pnpm test && pnpm typecheck` in `server/` and `client/`; `pnpm build` in `client/` (catches runtime imports from `@devdigest/shared`).
- **E2E:** existing `e2e/specs/05-pr-diff.flow.json` must still pass unchanged (no new flow in scope).
- **Manual:** the checklist in T14 on the running stack (`./scripts/dev.sh`).

## Risks & mitigations
- Pattern semantics are ambiguous for root-anchored globs (`server/dist/app.js` is classified `core` under D3) → pinned by explicit test rows and recorded in the spec; flipping to "any depth" is a one-line change in `constants.ts` + two rows. Ask the mentor if unsure.
- `GET /pulls/:id` replaces `pr_files` with a non-transactional delete + insert; a concurrent `GET /pulls/:id/smart-diff` (both refetch on window focus) can read zero or partial files → D11 fallback to the flat list keeps every file visible until the next refetch. **Out-of-scope discovery:** wrapping that delete + insert in a transaction in `server/src/modules/pulls/routes.ts` would remove the race.
- Two data sources on the client (route for counters, reviews for cards) can disagree for one refetch cycle → both keys are invalidated together (T8, T11) and the client helper mirrors the server rule with the same test cases (T9 vs `pulls-aggregates.test.ts`).
- Sticky group header under a sticky, variable-height PR header → measured offset passed as a prop (T10/T11); verified manually, since jsdom cannot test sticky.
- Default visibility of comments changes for PRs with findings (D7) → PRs without findings behave as before; documented in the client spec.
- Editing an existing shared contract in two vendored copies → additive enum change, one task owns both files, acceptance is an empty `diff`.
- `finding.file` path format may differ from `pr_files.path` (e.g. leading `./`) → exact match by design (grounding already ties findings to diff paths); a mismatching finding stays on the Agent runs tab (D6). Note it in INSIGHTS if observed.
- Shared `diff-viewer` importing a route-local component would invert the dependency direction → `renderFinding` injection (D10) plus a grep in T7's acceptance.
- Empty groups hidden on the client (D4) vs. a literal reading of "five groups" → the server always returns five; showing empty headers is a one-line change in `groupFiles`.

## Red-flags check
- [x] Every requirement maps to a task (R1/R2 → T3, T4, T9, T10, T11 · R3 → T4, T9, T10 · R4 → T7 · R5 → T6, T7, T11 · R6 → T11 · R7 → T3 · R8 → T1, T5 · R9 → T4, T5 · R10 → T6, T7 · R11 → T11 · R12 → T6, T7 · R13 → T7, T11 · R14 → T10, T11 · R15 → T11 · R16 → T10, T11 · R17 → T8, T11 · R18 → T2, T7, T10, T11 · R19 → T3–T7, T9–T13)
- [x] Dependencies form a DAG (no cycles)
- [x] Concurrent tasks have non-overlapping Owned paths
- [x] Every Acceptance is measurable
- [x] No edits to existing shared contracts without an explicit callout (T1: `SmartDiffRole`, both copies)
