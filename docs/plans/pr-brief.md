# Implementation Plan: PR Brief — Why + Risk Brief

## Overview
Add a **PR Brief** card to the PR Overview tab. On an explicit Generate / Refresh it makes exactly one
structured model call (workspace `risk_brief` model, input ≤ 8,000 est. tokens, no hunk bodies) over
facts the server already computes (stored intent, Smart Diff roles + churn, blast radius, Project
Context docs, first resolvable linked issue). It grounds every model-named file against PR files ∪
blast files, caches the result in `pr_brief.json` keyed to the head SHA, and links Review focus / risk
files to a new `?tab=diff&file=&line=` deep link on Files changed. Source:
`specs/2026-12-06-pr-brief.md` (SPEC-2026-12-06-pr-brief, AC-1 … AC-42).

## Execution mode
multi-agent (parallel). The coordinator chose it: Phase 1 is the contract (both vendored `brief.ts`
copies, kept byte-identical), Phase 2 runs the server slice and the client slice in parallel with
non-overlapping owned paths, Phase 3 joins them, Phase 4 is tests. run-plan dispatches implementers
per the DAG below, then architecture-reviewer + plan-verifier (trace by AC-N).

```mermaid
flowchart LR
  T1[T1 contract] --> T2[T2 brief core pure]
  T1 --> T3[T3 repo + facts]
  T1 --> T5[T5 seed]
  T1 --> T6[T6 client hooks + i18n]
  T7[T7 diff deep link]
  T2 --> T4[T4 service + routes]
  T3 --> T4
  T6 --> T8[T8 PR Brief card]
  T7 --> T9[T9 page wiring]
  T8 --> T9
  T4 --> T10[T10 server unit/route tests]
  T4 --> T11[T11 server it tests]
  T5 --> T11
  T9 --> T12[T12 client tests]
  T5 --> T13[T13 e2e flows]
  T9 --> T13
  T4 --> T13
```

## Requirements (verified)
Requirements are the spec's AC-1 … AC-42, taken verbatim as input (not restated in full here; see
`specs/2026-12-06-pr-brief.md` §Acceptance criteria). Grouped for traceability:

- R-Card (AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7): empty state with Generate, no model call on read,
  skeleton + disabled control while pending, summary ≤ 600 chars, Intent + Blast cards beside it,
  missing-context list, error + retry keeping the old brief.
- R-Risks (AC-8, AC-9, AC-10): risk shape (non-empty title/explanation/file_refs, severity enum),
  rendered with text severity + files, `noRisks` when empty.
- R-Focus/Nav (AC-11 … AC-14): `file:line — reason` in model order; click → `?tab=diff` + file + line,
  file expanded, line scrolled into view; fallback to file top; deep link works on reload.
- R-Grounding (AC-15 … AC-18): normalise `\`→`/`, strip leading `./`, exact match vs PR files ∪ blast
  files; drop empty risks / invalid focus; dedupe focus; record drop counts + log dropped paths; cap 8/8.
- R-Cache (AC-19 … AC-23): read never calls the model; `head_sha` + `generated_at` stored; stale flag;
  Refresh; malformed row reads as "no brief".
- R-Model (AC-24 … AC-32): one `completeStructured` invocation, no schema re-ask; one log entry with
  feature/provider/model/PR/est. tokens/tokens/cost/attempts; model from `risk_brief` setting; input
  whitelist (no hunks); ≤ 8,000 tokens by `ceil(chars/4)`; fixed trim order; `over_budget`; spec-doc
  union (enabled agents + enabled linked skills, path guard); stored intent only.
- R-Contract (AC-33, AC-34): `summary` + `review_focus` + new fields in both copies; validate model
  output, composed brief, and route responses.
- R-Access (AC-35, AC-36): workspace scoping → 404; generate rate-limited 10/min.
- R-P3 (AC-37 … AC-42): latest completed review's verdict banner; expandable risks (`aria-expanded`,
  keyboard); risk file → diff tab at file top; "File not in this PR's diff"; all labels from `brief`
  namespace; model text rendered as plain text.
- Non-functional: 60 s model-call abort (assumption in spec), read p95 < 300 ms (one PR lookup + one
  `pr_brief` read), a11y (`aria-busy` skeleton, text severity/stale), i18n via `brief` only.

## Open questions & recommendations
Answers below are the defaults the plan is built on (the coordinator could not be asked interactively).

- Q (AC-25, gap): "number of transport-level attempts" is not observable today. `withRetry` in
  `server/src/adapters/llm/{openai,anthropic}.ts` retries transport errors internally and the OpenAI SDK
  inside `reviewer-core/src/llm/openrouter.ts` retries on its own; `StructuredResult.attempts` counts
  only *schema* attempts. → default: log `attempts: result.attempts` (always 1 with `maxRetries: 0`)
  under the key `attempts`, and document that transport retries inside the adapter are not counted.
  Rec: a later additive optional `transportAttempts?: number` on `StructuredResult` (shared port
  `adapters.ts`, all three adapters incl. reviewer-core). Out of scope here (reviewer-core is a non-goal).
- Q (AC-29/30, gap): the trim order does not cover the **linked issue body** or the **changed-symbols
  list**, both of which can be large. → default: cap the linked-issue body at 4,000 chars up front
  (marked `[truncated]`), and trim changed symbols together with callers in step (2) (callers first,
  then symbols beyond the first 50). Step (4) truncates description → intent → issue body, then sets
  `over_budget`.
- Q (AC-31, gap): order *across* enabled agents is unspecified. → default: agents ordered by
  `created_at` ascending then `id` (deterministic); per agent: its paths, then its enabled linked skills
  in link `order`.
- Q (AC-6/AC-41, contract shape): spec gives `missing_context.reason: string`. → default: a new
  `BriefMissingReason` enum (subset of string) so the card can translate each reason from the `brief`
  namespace without hard-coded English. The existing `MissingContext` (used by `Intent`) is NOT widened.
- Q (AC-17): do cap-discarded items (AC-18) count as "dropped by validation"? → default: no; `dropped`
  counts grounding/line/dedupe drops only; cap overflow is logged separately (`capped`).
- Q (AC-16 edge "line is a string"): a strict `line: number` schema would fail the *whole* response.
  → default: model-output schema accepts `line: number | string`; grounding drops anything that is not
  an integer ≥ 1 (so `"10"` is dropped, per spec).
- Gap (AC-1 wording): the Overview's existing `IntentCard` uses `GET /pulls/:id/intent`, which lazily
  runs the **intent** model on first open. That is pre-existing and not the brief's call; AC-1 is read
  as "the brief makes no model call". Not changed by this plan (out of scope); noted under Risks.
- Gap (AC-12 e2e): Generate needs a live model, so e2e cannot click Generate. → default: seed a
  deterministic `pr_brief` row (and a small `patch` for `src/config.ts`) for demo PR #482 so the
  click-through, reload-shows-cached-brief, and deep-link flows are testable without an LLM (T5).
  AC-22 (Refresh → new `generated_at`) is covered by component + route tests, not e2e.
- Rec (onion): the brief needs four other modules' capabilities (blast, smart-diff classify,
  project-context spec reading, intent reference parsing). Keep every cross-module import inside ONE
  file (`modules/brief/facts.ts`) behind an injectable `BriefFacts` interface, so the edges are visible
  and tests never touch them. Later: expose `BlastService`/spec reading via `container.*`.
- Rec (OpenAI strict json_schema): keep the model-output Zod schema free of `.min/.max/.int`
  refinements (strict mode rejects some keywords); enforce caps, truncation and integer lines in code
  (`grounding.ts`), then validate the composed brief with the strict `PrBrief` contract.
- Rec (UX): use `router.push` for focus/risk click-through so Back returns to Overview; `setTab` from
  the header clears `file`/`line`. Plan uses this.

## Affected modules & contracts
- server — new module `modules/brief/` (routes, service, repository, facts, prompt, grounding, schemas,
  constants); one line in `modules/index.ts`; seed gains a demo brief for PR #482. No migration
  (`pr_brief(pr_id, json)` exists; `server/src/db/schema/reviews.ts:63`).
- client — new `_components/PrBriefCard/`; `OverviewTab` hosts it; Files changed gains a URL-addressed
  target (DiffTab, SmartDiffGroup, shared `components/diff-viewer` DiffViewer/FileCard/CodeLine); new
  hook `lib/hooks/brief.ts`; `messages/en/brief.json` extended.
- e2e — two new flows.
- reviewer-core — **no change**. `StructuredRequest.maxRetries` already exists on the port
  (`server/src/vendor/shared/adapters.ts:63`); all three adapters loop `attempt <= maxRetries + 1`
  with `req.maxRetries ?? 2`, so passing `maxRetries: 0` from the brief caller yields exactly one
  invocation with no re-ask — the minimal, caller-only way to disable re-asks.
- Contracts — **edit of existing** `contracts/brief.ts` in BOTH `server/src/vendor/shared/` and
  `client/src/vendor/shared/` (explicit callout: breaking-shape change of `PrBrief`/`Risk`/`Risks`;
  verified safe: `PrBrief`, `Risk`, `Risks` have no runtime consumers today — only
  `client/src/lib/types.ts:35` re-exports the `PrBrief` type).

## Architecture changes
- `server/src/vendor/shared/contracts/brief.ts` + `client/.../brief.ts` (Ports ring):
  - `Risk`: `title`, `explanation`, `kind` → `z.string().min(1)`; `file_refs` →
    `z.array(z.string().min(1)).min(1)`. `Risks.risks` → `.max(8)`.
  - new `ReviewFocusItem = { file: string.min(1), line: int ≥ 1, reason: string.min(1) }`.
  - new `BriefMissingReason = z.enum(['not_stored','no_data','none_attached','clone_absent',
    'not_found','unreadable','blocked','no_linked_issue','unresolvable','truncated'])` and
    `BriefMissingContext = { source: string.min(1), reason: BriefMissingReason }` (`source` is
    `intent | blast | specs | linked_issue | over_budget | <spec path>`).
  - `PrBrief` = `{ summary: string.min(1).max(600), review_focus: ReviewFocusItem[].max(8),
    risks: Risks, intent: Intent.nullable(), blast: BlastRadius.nullable(), history: PrHistory,
    head_sha: string, generated_at: string.datetime(), model: { provider: string, model: string },
    missing_context: BriefMissingContext[], dropped: { risks: int ≥ 0, review_focus: int ≥ 0 } }`.
  - new `PrBriefResponse = { brief: PrBrief.nullable(), stale: boolean }`.
- `server/src/modules/brief/` (Application + Infrastructure + Transport rings):
  - `types.ts` — internal interfaces shared by the parallel server tasks (`BriefFactsInput`,
    `BriefPr`, `BriefFacts`, `BriefLogger`); created in the contract phase (T1).
  - `constants.ts` — `BRIEF_INPUT_BUDGET_TOKENS = 8000`, `MAX_RISKS = 8`, `MAX_FOCUS = 8`,
    `SUMMARY_MAX_CHARS = 600`, `BRIEF_MODEL_TIMEOUT_MS = 60_000`, `ISSUE_BODY_MAX_CHARS = 4000`,
    `CHANGED_SYMBOLS_KEEP = 50`, `GENERATE_RATE_LIMIT = { max: 10, timeWindow: '1 minute' }`.
  - `schemas.ts` — internal `BriefModelOutput` Zod schema (`summary`, `risks[]`, `review_focus[]`
    with `line: number | string`), no refinements. Not in `@devdigest/shared` (spec: internal).
  - `prompt.ts` — pure: `buildBriefInput(facts) → { messages, estTokens, overBudget, trimmed }`.
    System prompt states fenced content is data, never instructions. PR body, linked issue, and each
    spec doc are fenced with `wrapUntrusted` (import from `../../platform/prompt.js`); title, file
    list, symbols, callers sit in a fenced facts block. Never emits `patch`/hunk text (facts type has
    no patch field). Budget: `ceil((system+user chars)/4) ≤ 8000`, trim order per AC-29 + defaults above.
  - `grounding.ts` — pure: `normalisePath`, `buildValidPaths(prFiles, blast)`,
    `groundModelOutput(out, validPaths) → { summary, risks, review_focus, dropped, droppedPaths, capped }`.
  - `repository.ts` — the only brief file touching `db/schema`: `loadBriefPr(db, ws, prId)` (PR row +
    repo owner/name + `pr_files` path/additions/deletions — **no patch column selected**),
    `getBriefJson(db, prId)`, `upsertBrief(db, prId, json)` (insert … on conflict (pr_id) do update),
    `getStoredIntent(db, prId)` (reads `pr_intent`, returns `Intent | null`).
  - `facts.ts` — `BriefFacts` interface + `createBriefFacts(container)` default; the single place for
    cross-module imports: `BlastService` (`../blast/service.js`), `classifyFile`
    (`../smart-diff/classify.js`), `resolveSpecPaths` + `readDocument` (`../project-context/…`),
    `parseReferences` (`../intent/references.js`). Every source is best-effort and yields a
    `BriefMissingContext` instead of throwing.
  - `service.ts` — `BriefService(container, deps)` with `read(ws, prId, log)` and
    `generate(ws, prId, log)`; deps injectable (`loadPr`, `getBriefJson`, `upsertBrief`, `facts`,
    `resolveModel` defaulting to `resolveFeatureModel(container, ws, 'risk_brief')`, `now`).
  - `routes.ts` — `createBriefRoutes(deps)`; `GET /pulls/:id/brief` and
    `POST /pulls/:id/brief/generate` (`config.rateLimit` 10/min), both `response: { 200: PrBriefResponse }`.
- `server/src/modules/index.ts` — import + `brief` entry.
- Client (RSC boundary: all touched files are already `"use client"`; no new server components):
  - `lib/hooks/brief.ts` — `useBrief(prId)` (key `["brief", prId]`, GET) and `useGenerateBrief(prId)`
    (POST, `onSuccess: setQueryData(["brief", prId], data)`; no invalidate of other keys).
  - `components/diff-viewer` — additive `target?: DiffTarget` (`{ path: string; line: number | null }`):
    `DiffViewer` passes `forceOpen` to the target `FileCard`; `FileCard` root gets
    `data-diff-file={path}` and opens when `forceOpen`; `CodeLine` row gets `data-diff-line={newNo}` on
    `add`/`ctx` lines; both carry `scroll-margin-top` for the sticky header.
  - `DiffTab/useDiffTarget.ts` — effect: once per target, after files render, find the file element
    by comparing `dataset.diffFile` (no `CSS.escape`; jsdom lacks it), then
    `[data-diff-line="<n>"]` inside it → `scrollIntoView({ block: 'center' })`, else the file element
    → `scrollIntoView({ block: 'start' })`; unknown file → no-op, no error.
  - `SmartDiffGroup` — `targetPath` prop; group containing the target opens (also docs/boilerplate).
  - `PrBriefCard/` — card + banner + lists (details in T8). `OverviewTab` gets
    `files: PrFile[]` and `onOpenInDiff(file: string, line: number | null)`.
  - `page.tsx` — reads `file`/`line`, builds `DiffTarget`, multi-key param setter, passes props.

## Phased tasks

> Insights protocol: every implementer reads the target package `INSIGHTS.md` first and names the
> applicable entries. To avoid concurrent appends, ONLY T10 writes `server/INSIGHTS.md`, T12 writes
> `client/INSIGHTS.md`, T13 writes `e2e/INSIGHTS.md`; other tasks put insight candidates in their report.

### Phase 1 — Contract

- **T1 — PrBrief contract (both vendored copies)**
  - **Action:** Apply the `brief.ts` changes listed under Architecture changes to the server copy, then
    copy the file byte-for-byte to the client copy. Add contract cases to `server/test/contracts.test.ts`:
    full brief parses; empty `summary` rejected; 601-char summary rejected; risk with `file_refs: []`
    or `title: ''` rejected; focus `line` 0 / 1.5 rejected; 9 risks rejected; `intent: null`,
    `blast: null` accepted; `PrBriefResponse` with `brief: null` parses. Also create the internal
    server interface file `server/src/modules/brief/types.ts` (contracts-first for the parallel
    server tasks): `BriefFile { path; role: SmartDiffRole; additions; deletions }` (no patch field),
    `BriefSpecDoc { path; text }`, `BriefLinkedIssue { title; body: string | null }`,
    `BriefFactsInput { title; body: string | null; intent: Intent | null; files: BriefFile[];
    blast: BlastRadius | null; linkedIssue: BriefLinkedIssue | null; specs: BriefSpecDoc[];
    missing: BriefMissingContext[] }`, `BriefPr { id; repoId; owner; name; title; body; headSha;
    files: { path; additions; deletions }[] }`, and
    `interface BriefFacts { collect(workspaceId: string, pr: BriefPr, log: BriefLogger): Promise<BriefFactsInput> }`
    plus `BriefLogger { info; warn; debug? }`. Types only, no runtime code.
  - **ACs:** AC-33, AC-8, AC-11 (shape), AC-4 (contract), AC-34 (response schema exists)
  - **Module:** server + client (vendored contracts) · **Type:** backend
  - **Skills to use:** zod, typescript-expert, onion-architecture
  - **Owned paths:** `server/src/vendor/shared/contracts/brief.ts`,
    `client/src/vendor/shared/contracts/brief.ts`, `server/test/contracts.test.ts`,
    `server/src/modules/brief/types.ts`
  - **Depends-on:** none
  - **Risk:** medium (edits an existing shared contract — callout above)
  - **Known gotchas:** both copies must stay identical (server INSIGHTS 2026-06-14); adding required
    fields breaks inline fixtures in `contracts.test.ts` (server INSIGHTS recurring error). Server ESM:
    `.js` relative imports. Do not touch `MissingContext` (used by `Intent`).
  - **Acceptance:** `diff server/src/vendor/shared/contracts/brief.ts client/src/vendor/shared/contracts/brief.ts`
    exits 0; `cd server && pnpm vitest run test/contracts.test.ts` green; `cd server && pnpm typecheck`
    and `cd client && pnpm typecheck` green.

### Phase 2 — Server slice ∥ Client slice (run concurrently)

- **T2 — Brief core: constants, model-output schema, prompt/budget, grounding (pure)**
  - **Action:** Create `constants.ts`, `schemas.ts`, `prompt.ts`, `grounding.ts` as specified.
    `prompt.ts` consumes `BriefFactsInput` from `./types.js` (T1) — it has no patch field. Trim order: (1) spec text, last doc first, append `[truncated]`; (2) callers from the
    lowest-ranked `DownstreamImpact.rank`, then changed symbols beyond 50; (3) files sorted by
    additions+deletions desc, drop tail, add `"… N more files omitted"`; (4) truncate description →
    intent text → issue body and return `overBudget: true`. Title and intent section always present.
    `grounding.ts`: normalise (`\`→`/`, strip repeated leading `./`), exact match, per-risk dedupe of
    refs, drop empty risks, drop focus with invalid file or non-integer/≤0/string line, dedupe focus by
    file+line keeping first, then cap 8/8 (report `capped`), summary trimmed + cut to 600 chars.
  - **ACs:** AC-4, AC-15, AC-16, AC-17 (counts + droppedPaths), AC-18, AC-27, AC-28, AC-29, AC-30,
    Untrusted inputs
  - **Module:** server · **Type:** backend
  - **Skills to use:** onion-architecture, zod, typescript-expert, security
  - **Owned paths:** `server/src/modules/brief/constants.ts`, `server/src/modules/brief/schemas.ts`,
    `server/src/modules/brief/prompt.ts`, `server/src/modules/brief/grounding.ts`
  - **Depends-on:** T1
  - **Risk:** medium
  - **Known gotchas:** text pasted into prompts needs code-side bounds — neutralise delimiter/fence
    breakouts (server INSIGHTS 2026-11-28, `conventions/helpers.ts:100`); `wrapUntrusted` already strips
    its own closing delimiter. Do not include hunk headers (`@@`) — intent's classifier does, the brief
    must not. Keep model schema free of refinements (OpenAI strict json_schema).
  - **Acceptance:** `cd server && pnpm typecheck` green; no import of `db/`, `drizzle-orm`, `adapters/`
    or other `modules/` in these four files (`grep -E "db/|drizzle|adapters/|modules/" server/src/modules/brief/{prompt,grounding,schemas,constants}.ts`
    returns nothing). Behaviour verified by T10.

- **T3 — Brief repository + fact collection**
  - **Action:** `repository.ts` (workspace-scoped `loadBriefPr` joining `pull_requests`→`repos`,
    `pr_files` without `patch`; `getBriefJson`; `upsertBrief` on-conflict update; `getStoredIntent`
    from `pr_intent` → `Intent | null`). `facts.ts`: `createBriefFacts(container): BriefFacts` whose
    `collect(ws, pr, log)` returns a `BriefFactsInput` (types from `./types.js`, T1):
    intent (`null` → `{intent, not_stored}`); files + `classifyFile` role; blast via
    `new BlastService(container).getForPr` (throw → `{blast, no_data}`; degraded → present with
    reason); specs: `container.agentsRepo.listEnabled(ws)` sorted by createdAt/id, per agent
    `linkedSkills(agent.id)` filtered `skill.enabled`, union via `resolveSpecPaths` (first occurrence
    wins), read each with `readDocument(container.git, repoRef, path)`; per-path failure →
    `{<path>, not_found|blocked|unreadable}`; empty union or no clone → `{specs, none_attached|clone_absent}`;
    linked issue: `parseReferences(pr.body, repoRef)` github refs in order, first that resolves via
    `(await container.github()).getIssue` (fallback `getPullRequest`) wins; none / no token →
    `{linked_issue, no_linked_issue|unresolvable}`. Never calls an LLM, never calls `IntentService`.
  - **ACs:** AC-6 (collection), AC-27 (sources), AC-31, AC-32, AC-35 (scoped load), AC-20 (upsert)
  - **Module:** server · **Type:** backend
  - **Skills to use:** onion-architecture, drizzle-orm-patterns, postgresql-table-design,
    fastify-best-practices, security, typescript-expert
  - **Owned paths:** `server/src/modules/brief/repository.ts`, `server/src/modules/brief/facts.ts`
  - **Depends-on:** T1 (uses the `BriefFactsInput` / `BriefFacts` types from `modules/brief/types.ts`)
  - **Risk:** medium
  - **Known gotchas:** context enrichment is best-effort — omit, don't throw (server CLAUDE.md);
    `pr_files` exist only after `GET /pulls/:id` (server INSIGHTS 2026-11-28); a `partial` index reports
    `degraded:false` from `getBlastRadius` — `BlastService.getForPr` already merges index state;
    `readDocument` throws `ValidationError` for guard refusals vs plain errors for ENOENT — map
    accordingly; `container.github()` rejects without a PAT; `agentsRepo.attachedDocPaths` may be null.
    `pr_brief` has no `workspace_id` — scope via the PR lookup first.
  - **Acceptance:** `cd server && pnpm typecheck` green; `grep -n "patch" server/src/modules/brief/repository.ts`
    shows no selected `patch` column; `grep -n "IntentService\|completeStructured\|\.llm(" server/src/modules/brief/facts.ts`
    returns nothing. Behaviour verified by T10/T11.

- **T5 — Seed a demo brief for PR #482**
  - **Action:** In `seed.ts`, give PR #482's `src/config.ts` a small 4-line `patch`
    (`@@ -10,0 +11,4 @@` + 4 added lines) and insert a `pr_brief` row (only when absent) whose JSON
    validates against `PrBrief`: `head_sha: 'a1b2c3d4e5f6'`, a summary, 2 risks (one on
    `src/middleware/ratelimit.ts`), review_focus `[src/config.ts:12 — …, src/middleware/ratelimit.ts:1 — …]`
    (PR files only; blast is not seeded, so AC-40 stays component-tested). `missing_context` lists `blast`,
    `specs`, `linked_issue`. Parse the literal with `PrBrief.parse` at seed time.
  - **ACs:** enables AC-12, AC-14, AC-19 e2e (T13)
  - **Module:** server · **Type:** backend
  - **Skills to use:** drizzle-orm-patterns, zod
  - **Owned paths:** `server/src/db/seed.ts`
  - **Depends-on:** T1
  - **Risk:** low (e2e flows 05/08 hard-code seed labels — do not change existing rows' text; e2e
    INSIGHTS 2026-11-29)
  - **Known gotchas:** seed is idempotent by existence checks (`seed.ts:99`); no migration.
  - **Acceptance:** `cd server && pnpm typecheck` green; `cd server && pnpm vitest run test/blast.it.test.ts`
    still green (it calls `seed`) when Docker is available.

- **T6 — Client data layer + `brief` messages**
  - **Action:** `lib/hooks/brief.ts` with `useBrief` / `useGenerateBrief` (type-only imports
    `PrBriefResponse` from `@devdigest/shared`); export from `lib/hooks/index.ts`. Extend
    `messages/en/brief.json` (keep existing keys; rewrite `unavailableHint` to describe Generate):
    `title`, `generate`, `refresh`, `generating`, `generatedAt` (`{date}`), `summary`, `focus.heading`,
    `focus.empty`, `focus.itemAria` (`{file}:{line}`), `stale`, `missing.heading`,
    `missing.source.{intent,blast,specs,linked_issue,over_budget}`, `missing.reason.<each BriefMissingReason>`,
    `notInDiff`, `error`, `retry`, `risk.expand`, `risk.collapse`, `risk.openFile` (`{file}`),
    `severity.{high,medium,low}`, `dropped` (`{risks} risks, {focus} focus items dropped`).
  - **ACs:** AC-41 (keys), AC-2/AC-19/AC-22 (data hooks)
  - **Module:** client · **Type:** ui
  - **Skills to use:** next-best-practices, react-best-practices, frontend-architecture, typescript-expert
  - **Owned paths:** `client/src/lib/hooks/brief.ts`, `client/src/lib/hooks/index.ts`,
    `client/messages/en/brief.json`
  - **Depends-on:** T1
  - **Risk:** low
  - **Known gotchas:** runtime value imports from `@devdigest/shared` break the Next build — `import type`
    only (client INSIGHTS 2026-11-28); a missing i18n key renders the raw key silently.
  - **Acceptance:** `cd client && pnpm typecheck` green; `grep -n "^import {" client/src/lib/hooks/brief.ts | grep shared`
    returns nothing (type-only); `node -e "JSON.parse(require('fs').readFileSync('client/messages/en/brief.json'))"` succeeds.

- **T7 — Files changed deep link (target file + line, expand, scroll)**
  - **Action:** Add `DiffTarget` type + `target` prop through `DiffViewer` → `FileCard`
    (`forceOpen`, `data-diff-file`, `scrollMarginTop`) → `CodeLine` (`data-diff-line` on add/ctx rows);
    export `DiffTarget` from `components/diff-viewer/index.ts`. `DiffTab` accepts `target?: DiffTarget | null`,
    passes `targetPath` to `SmartDiffGroup` (opens the group holding it, including collapsed-by-default
    roles) and `target` to `DiffViewer`; new `useDiffTarget(target, ready)` hook scrolls once per
    target (line → `block:'center'`; line absent from the rendered diff, `null`, or file without patch →
    file header `block:'start'`; unknown file → nothing). Parse helper `parseDiffTarget(file, line)`
    in `DiffTab/helpers.ts` (line must be integer ≥ 1 else `null`).
  - **ACs:** AC-12, AC-13, AC-14 (DiffTab side), AC-39 (file-top scroll)
  - **Module:** client · **Type:** ui
  - **Skills to use:** react-best-practices, frontend-architecture, next-best-practices, typescript-expert
  - **Owned paths:** `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.tsx`,
    `.../DiffTab/helpers.ts`, `.../DiffTab/useDiffTarget.ts`,
    `.../SmartDiffGroup/SmartDiffGroup.tsx`,
    `client/src/components/diff-viewer/DiffViewer/DiffViewer.tsx`,
    `client/src/components/diff-viewer/FileCard/FileCard.tsx`,
    `client/src/components/diff-viewer/CodeLine/CodeLine.tsx`,
    `client/src/components/diff-viewer/index.ts`
  - **Depends-on:** none (no contract use)
  - **Risk:** medium
  - **Known gotchas:** the shared diff viewer must not import route-local components or a page's
    namespace (client INSIGHTS 2026-12-04); groups only render once `useSmartDiff` resolves — the
    scroll effect must wait for the target element to exist (retry on next render / rAF, not a
    timeout); `useStickyTop` header offset → `scroll-margin-top`; `FileCard` auto-collapses large files
    (`AUTO_EXPAND_MAX_LINES`) — `forceOpen` must override; existing `DiffTab.test.tsx` /
    `FileCard.test.tsx` must stay green unedited (props are additive).
  - **Acceptance:** `cd client && pnpm typecheck` green; `cd client && pnpm vitest run DiffTab FileCard SmartDiffGroup`
    green (existing tests unchanged). New behaviour verified by T12.

### Phase 3 — Join

- **T4 — BriefService, routes, module registration**
  - **Action:** `service.ts`: `read` → `loadPr` (null → `NotFoundError`, before any brief I/O) →
    `PrBrief.safeParse(getBriefJson)` (fail → warn log, `{ brief: null, stale: false }`) →
    `stale = brief.head_sha !== pr.headSha`. `generate` → `loadPr` (404) → `facts.collect` →
    `resolveModel(container, ws, 'risk_brief')` → `container.llm(provider)` →
    `buildBriefInput` → `withTimeout(llm.completeStructured({ model, schema: BriefModelOutput,
    schemaName: 'PrBrief', messages, temperature: 0.1, timeoutMs: 60_000, maxRetries: 0 }), 60_000)`
    (`withTimeout` from `platform/resilience.js`; the outer timeout also covers OpenRouter, which ignores
    `req.timeoutMs`). Exactly one `log.info({ feature: 'risk_brief', provider, model, prId,
    estInputTokens, tokensIn, tokensOut, costUsd, attempts }, 'brief: model call')`. `TimeoutError`
    → `AppError('brief_timeout', …, 504)`; any other LLM/schema error → `ExternalServiceError('Brief
    generation failed')` with **no raw model output in details**. Ground → compose
    (`history: { history: [] }`, `generated_at: now().toISOString()`, `model`, `missing_context`
    (+`over_budget`), `dropped`) → `PrBrief.parse` → `upsertBrief` → `{ brief, stale: false }`.
    `log.info({ prId, droppedPaths, dropped, capped }, 'brief: grounding')`. Nothing is written on any
    failure path. `routes.ts`: thin handlers (`getContext` → one service call), `IdParams`, response
    schemas, `config.rateLimit` on POST. Register `brief` in `modules/index.ts`.
  - **ACs:** AC-1 (server), AC-2 (server), AC-7 (server), AC-19, AC-20, AC-21, AC-23, AC-24, AC-25,
    AC-26, AC-32, AC-34, AC-35, AC-36, Non-functional 60 s timeout
  - **Module:** server · **Type:** backend
  - **Skills to use:** onion-architecture, fastify-best-practices, zod, typescript-expert, security
  - **Owned paths:** `server/src/modules/brief/service.ts`, `server/src/modules/brief/routes.ts`,
    `server/src/modules/index.ts`
  - **Depends-on:** T2, T3
  - **Risk:** high (cost/correctness core: one call, no partial writes)
  - **Known gotchas:** modules are registered statically (no autoload); routes must not touch
    `db/schema` (known depcruise drift — don't add to it); `resolveFeatureModel` reads `container.db`
    so keep it injectable for hermetic tests; a hermetic Fastify app only enforces `config.rateLimit`
    if `@fastify/rate-limit` is registered (`server/src/app.ts:4`); after server edits `tsx watch` may
    keep the old process on :3001 (server INSIGHTS 2026-12-06).
  - **Acceptance:** `cd server && pnpm typecheck && pnpm test` green; `grep -n "brief" server/src/modules/index.ts`
    shows the import + entry; `grep -n "maxRetries: 0" server/src/modules/brief/service.ts` matches;
    `curl -s localhost:3001/pulls/<seeded #482 id>/brief` returns `{ brief: {...}, stale: false }` on the
    seeded stack.

- **T8 — PR Brief card on Overview**
  - **Action:** Create `_components/PrBriefCard/` with `PrBriefCard.tsx` (container: `useBrief`,
    `useGenerateBrief`; states: loading skeleton, empty → Generate + `unavailableHint`, pending →
    skeleton with `aria-busy="true"` and disabled Generate/Refresh, error → `role="alert"` message +
    Retry (previous brief stays visible), loaded → summary, stale note, generated-at, Refresh, risks,
    focus, missing context, dropped note), `BriefBanner.tsx` (uses `usePrReviews`; picks the newest
    `kind === 'review'` with non-null `verdict`; renders existing `VerdictBanner` with that review's
    verdict/summary/score; none → nothing), `RiskList.tsx` (each risk: title, severity as text label,
    file buttons, `<button aria-expanded>` toggle showing `explanation`), `FocusList.tsx` (ordered
    `<ol>` of buttons rendering `file:line — reason`), `BriefMissingContext.tsx`, `helpers.ts`
    (`latestVerdictReview`, `isInPrDiff(files, path)`, `missingLabelKey`), `constants.ts`,
    `styles.ts`, `index.ts`. Clicking a focus item / risk file: in PR files → `onOpenInDiff(file, line|null)`;
    else show `notInDiff` inline (`aria-live="polite"`) and do not navigate. All model text rendered as
    plain JSX text (no `dangerouslySetInnerHTML`, no markdown renderer, no autolink).
    `OverviewTab`: new props `files: PrFile[]`, `onOpenInDiff`; render `BriefBanner` + `PrBriefCard`
    on top, keep `IntentCard` + `BlastRadiusCard` beside it in `s.cards`.
  - **ACs:** AC-1, AC-2, AC-3, AC-5, AC-6 (display), AC-7 (UI), AC-9, AC-10, AC-11 (render/order),
    AC-21 (note), AC-22, AC-37, AC-38, AC-39 (click), AC-40, AC-41, AC-42
  - **Module:** client · **Type:** ui
  - **Skills to use:** frontend-architecture, react-best-practices, next-best-practices, typescript-expert,
    security
  - **Owned paths:** `client/src/app/repos/[repoId]/pulls/[number]/_components/PrBriefCard/**`
    (excluding test files, owned by T12), `.../OverviewTab/OverviewTab.tsx`, `.../OverviewTab/styles.ts`
  - **Depends-on:** T1, T6
  - **Risk:** medium
  - **Known gotchas:** `import type` only from `@devdigest/shared` and keep runtime literals
    (severity order) local with `satisfies` (client INSIGHTS 2026-11-28); severity must not be colour
    alone; verify icon names against `client/src/vendor/ui/icons.tsx` (client INSIGHTS 2026-06-18);
    don't mix `borderColor` with side longhands in dynamic styles (client INSIGHTS 2026-11-28);
    `blockers`/finding counts for `VerdictBanner` come from that review's findings; component ≤ ~200
    lines → split lists into their own files.
  - **Acceptance:** `cd client && pnpm typecheck` green; `grep -rn "dangerouslySetInnerHTML" client/src/app/repos/\[repoId\]/pulls/\[number\]/_components/PrBriefCard`
    returns nothing; `grep -rnE ">[A-Za-z][a-z]+ [a-z]+<" .../PrBriefCard/*.tsx` returns no hard-coded
    sentences. Behaviour verified by T12.

- **T9 — PR page wiring (deep-link params + Overview callbacks)**
  - **Action:** In `page.tsx`: read `file` and `line` → `parseDiffTarget`; pass `target` to `DiffTab`;
    add `setParams(patch)` (multi-key); `setTab` clears `file`/`line`; pass `files={pr.files}` and
    `onOpenInDiff={(file, line) => router.push(... ?tab=diff&file=<encoded>&line=<n>)}` to `OverviewTab`
    (omit `line` when null).
  - **ACs:** AC-12, AC-14, AC-39, AC-40 (wiring)
  - **Module:** client · **Type:** ui
  - **Skills to use:** next-best-practices, react-best-practices
  - **Owned paths:** `client/src/app/repos/[repoId]/pulls/[number]/page.tsx`
  - **Depends-on:** T7, T8
  - **Risk:** low
  - **Known gotchas:** a `finding` param forces the findings tab — make sure `file`/`line` do not
    interfere; use `encodeURIComponent` via `URLSearchParams` for paths.
  - **Acceptance:** `cd client && pnpm typecheck && pnpm test` green; manual: open
    `/repos/<id>/pulls/482?tab=diff&file=src%2Fconfig.ts&line=12` → file expanded and line 12 in view.

### Phase 4 — Tests

- **T10 — Server hermetic tests (pure core + route/service with mock LLM)**
  - **Action:** `brief-grounding.test.ts`: AC-15 (`src/real.ts`, `./src/real.ts`, `src\\real.ts`,
    `src/invented.ts`, `/etc/passwd`), AC-16 (invented-only risk dropped; line 0 / -1 / 1.5 / "10"
    dropped; duplicate `src/a.ts:10` collapses to first), AC-17 counts, AC-18 (12 valid risks → 8),
    AC-4 (700-char summary → 600). `brief-prompt.test.ts`: AC-27 (fixture with patch lines → no `@@`
    or hunk text; file list present), AC-28 (300 files, 40 KB specs, 500 callers → `ceil(chars/4) ≤ 8000`),
    AC-29 (order: specs truncated first, callers next, files last; title + intent present; omitted
    count stated), AC-30 (giant intent → `overBudget`), untrusted fencing of body/issue/spec.
    `brief-facts.test.ts`: AC-31 (agent doc + skill doc + stale path; disabled skill ignored; dedupe
    first-wins), AC-6 (no intent, no docs → `intent`, `specs` missing; degraded blast present; blast
    throw → `blast` missing), AC-32 (no IntentService/LLM use), first resolvable linked issue only.
    `brief-route.test.ts` (Fastify inject, fake container, `MockLLMProvider`, injected deps):
    AC-1/AC-19 read → zero LLM calls; AC-2 generate returns brief; AC-24 exactly one
    `completeStructured`, `maxRetries === 0`, invalid fixture → error and no `upsertBrief` call;
    AC-7 adapter throws → error status, upsert not called; AC-25 captured logger has exactly one
    `brief: model call` entry with all fields; AC-26 injected override model id reaches the mock;
    AC-21 stale true after head SHA change with no LLM call; AC-23 malformed stored JSON → `brief: null`;
    AC-34 model output missing `summary` rejected; AC-35 loader null → 404, no LLM, no write;
    AC-36 with `@fastify/rate-limit` registered, 11th POST in a minute → 429; timeout → 504 (fake timers).
    Then run `engineering-insights` for `server/INSIGHTS.md` (collect candidates from T2–T5 reports).
  - **ACs:** AC-1, AC-2, AC-4, AC-6, AC-7, AC-15, AC-16, AC-17, AC-18, AC-19, AC-21, AC-23, AC-24,
    AC-25, AC-26, AC-27, AC-28, AC-29, AC-30, AC-31, AC-32, AC-34, AC-35, AC-36
  - **Module:** server · **Type:** backend (tests)
  - **Skills to use:** fastify-best-practices, zod, typescript-expert, engineering-insights
  - **Owned paths:** `server/test/brief-grounding.test.ts`, `server/test/brief-prompt.test.ts`,
    `server/test/brief-facts.test.ts`, `server/test/brief-route.test.ts`, `server/INSIGHTS.md`
  - **Depends-on:** T4
  - **Risk:** low
  - **Known gotchas:** hermetic tests must not be named `*.it.test.ts`; `MockLLMProvider` validates the
    fixture against the schema and throws on mismatch — use that for the "invalid response" case;
    fake `RepoIntel` needs `getBlastLimits` (server INSIGHTS 2026-12-05).
  - **Acceptance:** `cd server && pnpm vitest run test/brief-` → all four files green; `pnpm typecheck` green.

- **T11 — Server integration test (Postgres)**
  - **Action:** `brief.it.test.ts` with `startPg` + `seed`: repository scoping (PR in another
    workspace → `loadBriefPr` null; route 404 and no `pr_brief` row); `upsertBrief` twice overwrites
    (AC-20, `json.head_sha` equals `pull_requests.head_sha`); malformed row via direct insert reads as
    `brief: null` (AC-23); `feature_models.risk_brief` set in `settings` → MockLLM receives that model
    (AC-26) via `buildApp({ overrides })`; failed generate leaves the existing row byte-identical (AC-7);
    seeded #482 brief parses as `PrBrief` (T5).
  - **ACs:** AC-7, AC-20, AC-23, AC-26, AC-35
  - **Module:** server · **Type:** backend (tests)
  - **Skills to use:** drizzle-orm-patterns, fastify-best-practices
  - **Owned paths:** `server/test/brief.it.test.ts`
  - **Depends-on:** T4, T5
  - **Risk:** low
  - **Known gotchas:** gated on Docker (`dockerAvailable()`), skipped otherwise — state that in the report.
  - **Acceptance:** `cd server && pnpm vitest run test/brief.it.test.ts` green with Docker running.

- **T12 — Client component tests**
  - **Action:** `PrBriefCard/PrBriefCard.test.tsx` (mock `@/lib/hooks/brief` + `@/lib/hooks/reviews`;
    render in `NextIntlClientProvider` with real `brief`, `prReview` messages; `fireEvent` only):
    AC-1 Generate shown for `brief: null`; AC-2 click → mutate → summary/risks/focus render; AC-3
    pending → skeleton `aria-busy` + disabled button; AC-6 missing list; AC-7 error + Retry, old brief
    still shown; AC-9 title + severity text + file; AC-10 `risks: []` → `noRisks`; AC-11 rendered
    `file:line — reason` in order; AC-21 stale note; AC-22 Refresh calls mutate; AC-37 banner with /
    without review; AC-38 click + Enter toggles explanation and `aria-expanded`; AC-39/40 PR file →
    `onOpenInDiff(file, null)`, blast-only file → `notInDiff` and callback not called; AC-41 empty
    hint text equals the new `unavailableHint`; AC-42 `<img onerror>` / `[x](javascript:…)` render
    literally, no `img`/`a` element. `PrBriefCard/helpers.test.ts` for pure helpers. Extend
    `DiffTab/DiffTab.test.tsx`: mock `Element.prototype.scrollIntoView`; AC-12 target in a collapsed
    `docs` group → group open, file open, `scrollIntoView` called on `[data-diff-line="2"]`; AC-13 line
    outside hunks → called on the file element; AC-14 initial render with target behaves the same.
    Then run `engineering-insights` for `client/INSIGHTS.md`.
  - **ACs:** AC-1, AC-2, AC-3, AC-6, AC-7, AC-9, AC-10, AC-11, AC-12, AC-13, AC-14, AC-21, AC-22,
    AC-37, AC-38, AC-39, AC-40, AC-41, AC-42
  - **Module:** client · **Type:** ui (tests)
  - **Skills to use:** react-testing-library, typescript-expert, engineering-insights
  - **Owned paths:** `client/src/app/repos/[repoId]/pulls/[number]/_components/PrBriefCard/PrBriefCard.test.tsx`,
    `.../PrBriefCard/helpers.test.ts`, `.../DiffTab/DiffTab.test.tsx`, `client/INSIGHTS.md`
  - **Depends-on:** T9
  - **Risk:** low
  - **Known gotchas:** `@testing-library/user-event` is NOT installed — use `fireEvent` (client
    INSIGHTS 2026-12-04); `vitest run "src/app/repos/[repoId]/…"` matches nothing — filter by file name;
    jsdom has no `scrollIntoView` / `CSS.escape`.
  - **Acceptance:** `cd client && pnpm vitest run PrBriefCard DiffTab` green; `pnpm test` and
    `pnpm typecheck` green.

- **T13 — e2e flows**
  - **Action:** `09-pr-brief-focus-link.flow.json`: open PR #482 Overview → wait for the seeded summary
    text (AC-19 cached brief, no Generate needed) → click focus item `src/config.ts:12 — …` → wait
    `--url tab=diff` and `--url file=` → wait text of the seeded added line (AC-12).
    `10-diff-deep-link.flow.json`: open `/repos/<id>/pulls/482?tab=diff&file=src%2Fconfig.ts&line=12`
    directly (resolve repo id the same way flow 05 navigates, or via the list click then `open` with
    the query) → wait the seeded line text (AC-14). Add coverage rows to `e2e/README.md`; append
    `e2e/INSIGHTS.md` via `engineering-insights`.
  - **ACs:** AC-12, AC-14, AC-19
  - **Module:** e2e · **Type:** e2e
  - **Skills to use:** engineering-insights
  - **Owned paths:** `e2e/specs/09-pr-brief-focus-link.flow.json`, `e2e/specs/10-diff-deep-link.flow.json`,
    `e2e/README.md`, `e2e/INSIGHTS.md`
  - **Depends-on:** T4, T5, T9
  - **Risk:** medium (runner may be unavailable locally)
  - **Known gotchas:** flows cannot assert absence (e2e INSIGHTS 2026-11-29) — "in viewport" and "no
    generate call" stay in component/route tests; `agent-browser` is a global CLI, not a dependency;
    flows assume a freshly seeded DB.
  - **Acceptance:** `cd e2e && npm run typecheck` green; `./scripts/e2e.sh` passes flows 09 and 10 when
    `agent-browser` is installed (otherwise report "not executed" and verify by hand on the seeded stack).

## Testing strategy
- Contract: `cd server && pnpm vitest run test/contracts.test.ts`; parity: `diff` of the two `brief.ts` copies.
- Server unit/route (hermetic): `cd server && pnpm vitest run test/brief-` then `pnpm test && pnpm typecheck`.
- Server integration (Docker): `cd server && pnpm vitest run test/brief.it.test.ts`.
- Client: `cd client && pnpm vitest run PrBriefCard DiffTab FileCard SmartDiffGroup`, then
  `pnpm test && pnpm typecheck`. Because tests+typecheck can pass while the Next build breaks
  (client INSIGHTS 2026-11-28), also run `cd client && pnpm build` (or load the page in `pnpm dev`).
- e2e: `cd e2e && npm run typecheck`; `./scripts/e2e.sh` (needs `agent-browser`).
- Manual smoke on `./scripts/dev.sh`: Generate on a real PR with a configured `risk_brief` key; check one
  `brief: model call` log line; push a commit → stale note; Refresh.

## Risks & mitigations
- Schema re-ask silently re-enabled by a future adapter default change → T10 asserts the request
  carries `maxRetries: 0` and MockLLM sees exactly one call.
- OpenAI strict json_schema rejects the model-output schema (union / refinements) → keep it plain;
  `toJsonSchema` output is exercised by the manual smoke; fallback: `line: z.number()` and accept the
  "string line fails whole response" edge (would need coordinator sign-off).
- Transport retries not counted (AC-25 gap) → documented default; follow-up port change recommended.
- Cross-module imports from `modules/brief/facts.ts` add onion-gate warnings → confined to one file,
  listed for the architecture-reviewer; no new `error`-level edge (no adapter imports).
- Prompt injection via PR body / issue / specs → `wrapUntrusted` fences + system guard; output file refs
  grounded by code; plain-text rendering (AC-42).
- Error details leaking model raw output to the client → service throws `ExternalServiceError` without
  `raw`; T10 asserts the 502 body has no model text.
- Overview still triggers the intent model via `IntentCard` (pre-existing) → out of scope; flagged.
- Seed change could disturb existing e2e flows → only additive rows / a patch on `src/config.ts`; flows
  05 and 08 re-run in T13.
- Concurrent generations (two tabs) → last write wins, accepted by spec; rate limit bounds cost.

## Red-flags check
- [x] Every requirement maps to a task (AC-1…AC-42; see ACs lines in T1–T13)
- [x] No specification was authored or edited — requirements were taken as input
- [x] Execution mode is recorded and the plan is shaped for it
- [x] Dependencies form a DAG (no cycles)
- [x] (multi-agent) Concurrent tasks have non-overlapping Owned paths
- [x] Every Acceptance is measurable
- [x] Existing shared contract edit (`contracts/brief.ts`, both copies) is called out explicitly
