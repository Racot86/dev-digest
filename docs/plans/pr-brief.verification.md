# PR Brief: final verification (branch `feat/hw5`, after fix-loop 1)

Spec: `specs/2026-12-06-pr-brief.md` (AC-1..AC-42). Plan: `docs/plans/pr-brief.md` (T1..T13).

Path shorthand, used only to keep the tables readable:
- `PULL/` = `client/src/app/repos/[repoId]/pulls/[number]/`
- `BRIEF/` = `server/src/modules/brief/`

## Commands run

| Command | Result |
|---|---|
| `cd server && pnpm typecheck` | pass, no errors |
| `cd server && pnpm exec vitest run test/contracts.test.ts test/brief-grounding.test.ts test/brief-facts.test.ts test/brief-route.test.ts test/brief-prompt.test.ts test/brief-hunk-ranges.test.ts test/brief.it.test.ts` | **7 files, 81 tests passed**, 0 failed |
| `cd client && pnpm typecheck` | pass, no errors |
| `cd client && pnpm test` | **36 files, 154 tests passed**, 0 failed |

Per-file server counts:

| File | Tests |
|---|---|
| `brief-hunk-ranges` | 5 |
| `brief-grounding` | 12 |
| `contracts` | 13 |
| `brief-facts` | 16 |
| `brief-prompt` | 11 |
| `brief-route` | 14 |
| `brief.it` (Postgres) | 10 |

The client smoke tests print a recharts "width(0)" warning. It is pre-existing and unrelated to the brief.

## Traceability: AC-1..AC-42

Client tests are not tagged with AC ids. They are cited by test name.

| AC | Implementation | Test | Status |
|---|---|---|---|
| AC-1 | `BRIEF/service.ts:47-56` (read returns `{brief:null}`); `client/src/lib/hooks/brief.ts:11` (GET only) | `brief-route` "AC-1/AC-19 nothing stored..."; `brief.it` "GET with nothing stored..."; `PrBriefCard.test` "empty state offers Generate (no auto call)" | done |
| AC-2 | `BRIEF/routes.ts:29`; `client/src/lib/hooks/brief.ts:21` | `brief-route` "AC-2/AC-24/AC-26..."; `PrBriefCard.test` "empty state... click mutates" | done |
| AC-3 | `PULL/_components/PrBriefCard/PrBriefCard.tsx:36,49-50` (`aria-busy`, `Skeleton`) | `PrBriefCard.test` "pending shows a busy skeleton region and disables the control" | done |
| AC-4 | `BRIEF/constants.ts:7` (`SUMMARY_MAX_CHARS` 600); `server/src/vendor/shared/contracts/brief.ts:201` (`min(1).max(600)`) | `brief-grounding` "AC-4" (x2); `contracts` PrBrief summary 600/601 | done |
| AC-5 | `PULL/_components/OverviewTab/OverviewTab.tsx:28-36` (`PrBriefCard` beside `IntentCard`/`BlastRadiusCard`) | `OverviewTab.test` "shows the PR Brief beside the intent and blast-radius cards, and keeps the brief when they are unavailable" | done |
| AC-6 | `BRIEF/facts.ts:44` (`createBriefFacts`, missing-context entries) | `brief-facts` "AC-6" (x2) | done |
| AC-7 | `BRIEF/service.ts:94-99` (catch, `ExternalServiceError`, nothing stored) | `brief-route` "AC-7 adapter failure..."; `brief.it` "failed generation keeps previous brief byte-identical", "failed first generation stores nothing"; `PrBriefCard.test` "generation error shows an alert with Retry..." | done |
| AC-8 | `server/src/vendor/shared/contracts/brief.ts` (risk schema); `BRIEF/grounding.ts:63` (drops empty title/explanation) | `contracts` PrBrief; `brief-grounding` "AC-16 drops empty title / explanation..." | done |
| AC-9 | `PULL/_components/PrBriefCard/RiskList.tsx:29-33` (severity text via `t('severity.*')`) | `PrBriefCard.test` "loaded: ... risks by severity with text labels" | done |
| AC-10 | `PULL/_components/PrBriefCard/RiskList.tsx` (`noRisks` message) | `PrBriefCard.test` "shows the noRisks message when the brief has no risks (AC-10)" | done |
| AC-11 | `server/src/vendor/shared/contracts/brief.ts` (`line` positive integer); `BRIEF/grounding.ts:101-102` | `contracts` (invalid `line` values); `brief-grounding` "AC-16 drops focus items with line 0, -1, 1.5, "10", NaN..." | done |
| AC-12 | `PULL/_components/PrBriefCard/FocusList.tsx:36`; `PULL/page.tsx:92-97` (`openInDiff` sets `file`/`line`) | `PrBriefCard.test` "PR file opens the diff (focus with line...)"; `DiffTab.test` "deep link into a collapsed group opens it and scrolls the target line to the centre" (async, waitFor) | done |
| AC-13 | `PULL/_components/DiffTab/useDiffTarget.ts:1-3` (line missing falls back to file header) | `DiffTab.test` "a line outside the rendered hunks falls back to the file header; null line too" | done |
| AC-14 | `PULL/page.tsx:100` (`parseDiffTarget(search.get("file"), search.get("line"))`); `client/src/components/diff-viewer/FileCard/FileCard.tsx:99` (`data-diff-file`); `CodeLine.tsx:56` (`data-diff-line`) | `DiffTab.test` deep-link tests; `e2e/specs/10-diff-deep-link.flow.json` (not executed, see deviations) | done |
| AC-15 | `BRIEF/grounding.ts:18,25` (`normalisePath`, `buildValidPaths`) | `brief-grounding` "AC-15 normalises real paths and drops invented/absolute ones" | done |
| AC-16 | `BRIEF/grounding.ts:63-102` | `brief-grounding` "AC-16" (x4) | done |
| AC-17 | `BRIEF/grounding.ts:10-14`; `BRIEF/service.ts:120-122` (`brief: grounding` log); `BRIEF/service.ts:139` (`dropped` stored) | `brief-grounding` "AC-17 dropped counts..."; `brief-route` "AC-17 logs one `brief: grounding` entry with the invented path and dropped counts" | done |
| AC-18 | `BRIEF/constants.ts:5-6` (`MAX_RISKS`/`MAX_FOCUS` 8) | `brief-grounding` "AC-18 12 valid risks and 12 valid focus items are capped to 8" | done |
| AC-19 | `BRIEF/service.ts:47-56`; GET route `BRIEF/routes.ts:20` | `brief-route` "AC-1/AC-19", "AC-19/AC-21"; `brief.it` "...zero LLM calls (AC-1, AC-19)" | done |
| AC-20 | `BRIEF/service.ts:128-139` (composed with head_sha, generated_at); `BRIEF/repository.ts` (upsert) | `brief.it` "generate stores the brief with head_sha + generated_at" and "second generate replaces the row" (AC-20) | done |
| AC-21 | `BRIEF/service.ts:56` (`stale: head_sha !== pr.headSha`); `PrBriefCard.tsx:57` | `brief-route` "AC-19/AC-21"; `brief.it` "head-SHA change makes the stored brief stale"; `PrBriefCard.test` "stale response shows the stale note" | done |
| AC-22 | `PrBriefCard.tsx:23-27` (Refresh when a brief exists) | `PrBriefCard.test` "loaded: ... Refresh" | done |
| AC-23 | `BRIEF/service.ts:51-54` (`safeParse`, malformed reads as null) | `brief-route` "AC-23"; `brief.it` "malformed stored row reads as brief:null" | done |
| AC-24 | `BRIEF/service.ts:83-90` (one `completeStructured`, `maxRetries: 0`) | `brief-route` "AC-2/AC-24/AC-26..."; `brief.it` "failed generation keeps previous brief..." (AC-24) | done |
| AC-25 | `BRIEF/service.ts:102-116` (one `brief: model call` log with feature, provider, model, tokens, cost, attempts, trimmed, duration) | `brief-route` "AC-25 logs exactly one `brief: model call` entry carrying all fields" | done (judged deviation: attempts) |
| AC-26 | `BRIEF/service.ts:76` (`resolveModel(workspaceId, 'risk_brief')`); `server/src/vendor/shared/contracts/platform.ts:18` | `brief-route` "AC-2/AC-24/AC-26"; `brief.it` "uses the model from the risk_brief feature setting (AC-26)" | done |
| AC-27 | `BRIEF/prompt.ts:199` (`buildBriefInput`); `BRIEF/facts.ts:142` (`parseIssueRefsInOrder`) | `brief-prompt` "AC-27 lists files with role and churn, and never renders hunk text"; `brief-facts` "parseIssueRefsInOrder (AC-27)", "files carry role and churn but no patch field", "linked issue stays inside the PR repo" | done |
| AC-28 | `BRIEF/constants.ts:4` (`BRIEF_INPUT_BUDGET_TOKENS` 8000); `BRIEF/prompt.ts` | `brief-prompt` "AC-28 300 files + 40 KB specs + 500 callers fits the budget" and adversarial fixtures | done |
| AC-29 | `BRIEF/prompt.ts` (trim order: specs, callers, files; omission stated) | `brief-prompt` "AC-29 trims specs first, then callers, then files..." | done |
| AC-30 | `BRIEF/prompt.ts` (`overBudget`); `BRIEF/service.ts:126` (`over_budget`/`truncated` missing entry) | `brief-prompt` "AC-30 a giant intent cannot fit..."; `brief-route` "AC-30 an over-budget input is stored with missing_context over_budget/truncated" | done |
| AC-31 | `BRIEF/facts.ts:77-107` (union of agent and enabled-skill docs, de-duplicated, first wins) | `brief-facts` "AC-31 unions agent + enabled-skill docs..." | done |
| AC-32 | `BRIEF/facts.ts` (reads stored intent only, no model call) | `brief-facts` "AC-32 never touches a model, and only the stored intent is read" | done |
| AC-33 | `server/src/vendor/shared/contracts/brief.ts:200-216`; client copy `client/src/vendor/shared/contracts/brief.ts` (modified) | `contracts` "PrBrief contract" (13 tests in the file) | done |
| AC-34 | `BRIEF/schemas.ts` (model-output schema); `BRIEF/service.ts:128-142` (composed brief validated before store) | `brief-route` "AC-34 model output without `summary` is rejected, nothing stored" | done |
| AC-35 | `BRIEF/repository.ts:18` (PR resolved within workspace); `BRIEF/service.ts:48` | `brief-route` "AC-35" (x2); `brief.it` "PR from another workspace is 404 on read and generate" | done |
| AC-36 | `BRIEF/constants.ts:15` (`max: 10`, `1 minute`); `BRIEF/routes.ts:33`; `BRIEF/service.ts:89,97` (timeout, 504) | `brief-route` "AC-36 hung model call times out with 504" and "11th generate in a minute is 429; GET is unaffected" | done |
| AC-37 | `PULL/_components/PrBriefCard/BriefBanner.tsx:12-17`; `helpers.ts` (`latestVerdictReview`) | `PrBriefCard.test` "verdict banner follows the latest completed review and is absent without one"; `helpers.test` "latestVerdictReview..." | done |
| AC-38 | `PULL/_components/PrBriefCard/RiskList.tsx:37,62` (`aria-expanded`, explanation) | `PrBriefCard.test` "risk toggle exposes aria-expanded and reveals the explanation" | done |
| AC-39 | `PULL/_components/PrBriefCard/RiskList.tsx` (`parseFileRef`, `onOpenInDiff`); `useOpenRef.ts` | `PrBriefCard.test` "PR file opens the diff (... risk file without)"; `helpers.test` "parseFileRef..." | done |
| AC-40 | `PULL/_components/PrBriefCard/useOpenRef.ts:12` (`isInPrDiff`); `NotInDiff.tsx` | `PrBriefCard.test` "...blast-only file shows notInDiff and no navigation"; `helpers.test` "isInPrDiff matches exact paths only" | done |
| AC-41 | `PrBriefCard.tsx:13` (`useTranslations("brief")`); `client/messages/en/brief.json` | `PrBriefCard.test` (labels asserted through messages); `client` typecheck | done |
| AC-42 | `RiskList.tsx:33,62`, `FocusList.tsx` (plain JSX text, no markdown or `dangerouslySetInnerHTML`) | `PrBriefCard.test` "renders model text literally: no img or link elements from markup/markdown" | done |

## Plan tasks T1..T13

| Task | Scope | Status |
|---|---|---|
| T1 | PrBrief contract in both vendored copies | done: `server/src/vendor/shared/contracts/brief.ts:200` and the client copy |
| T2 | Constants, model-output schema, prompt/budget, grounding | done: `BRIEF/constants.ts`, `schemas.ts`, `prompt.ts`, `grounding.ts`, `hunk-ranges.ts` |
| T3 | Repository and fact collection | done: `BRIEF/repository.ts`, `BRIEF/facts.ts` |
| T4 | Service, routes, module registration | done: `BRIEF/service.ts`, `BRIEF/routes.ts`, `server/src/modules/index.ts:16,46` |
| T5 | Seed demo brief for PR #482 | done: `server/src/db/seed.ts:199-243`; `brief.it` "seeded PR #482 brief (T5) parses as PrBrief" |
| T6 | Client data layer and messages | done: `client/src/lib/hooks/brief.ts`, `client/messages/en/brief.json` |
| T7 | Files-changed deep link | done: `useDiffTarget.ts`, `client/src/components/diff-viewer/target.ts`, `FileCard.tsx`, `CodeLine.tsx` |
| T8 | PR Brief card | done: `PULL/_components/PrBriefCard/*` |
| T9 | Page wiring | done: `PULL/page.tsx:82-100`, `OverviewTab.tsx` |
| T10 | Server hermetic tests | done: `brief-grounding`, `brief-facts`, `brief-route`, `brief-prompt`, `brief-hunk-ranges`, `contracts` all pass |
| T11 | Server integration test | done: `server/test/brief.it.test.ts`, 10 tests pass |
| T12 | Client component tests | done: `PrBriefCard.test.tsx`, `helpers.test.ts`, `OverviewTab.test.tsx`, `DiffTab.test.tsx` |
| T13 | e2e flows | partial: `e2e/specs/09-pr-brief-focus-link.flow.json` and `10-diff-deep-link.flow.json` are written but not executed |

## Judged deviations (accepted)

1. **RiskList and FocusList are siblings in `OverviewTab`, not children of `PrBriefCard`.** `OverviewTab.tsx:28-36` places `PrBriefCard`, `RiskList` and `FocusList` side by side, so risks sit next to the intent card and focus below. Each component reads the same cached `["brief", prId]` query, so there is one source of truth and no extra call. All AC-8..AC-10, AC-12, AC-38..AC-40 behaviour is still covered by tests. Accepted.
2. **AC-25 `attempts` is the schema-validation attempt count.** `service.ts` logs `result.attempts` from the structured-completion adapter. With `maxRetries: 0` this is normally 1. Accepted.
3. **`@@` header line ranges are given to the model.** `BRIEF/hunk-ranges.ts` (`parseHunkRanges`) derives changed line ranges from hunk headers only. `brief-prompt` "renders changed line ranges (header-derived)... never hunk bodies" confirms no hunk text is sent, so AC-27 holds. The ranges let the model pick valid `line` values, and they are dropped before any file is trimmed. Accepted.
4. **e2e flows 09 and 10 were written but not executed because `agent-browser` is not installed.** The same behaviour is covered by the jsdom tests `DiffTab.test` and `PrBriefCard.test`. T13 stays partial.

## Open items

- Run `e2e/specs/09-pr-brief-focus-link.flow.json` and `10-diff-deep-link.flow.json` once `agent-browser` is available, then update `e2e/README.md` if the flows need adjustment.
- The client AC tests are not tagged with `AC-n` in their names (the server ones mostly are). This is cosmetic, but tagging would make traceability greppable.
- Not verified by this pass: runtime behaviour against a real LLM provider. All model calls in tests use a mock. Real-model grounding quality is unverified.

## Gate

**PASS**

| Result | Count |
|---|---|
| Verified (done) | 42 of 42 AC |
| Partial | 0 AC (T13 is partial at task level, see open items) |
| Missing | 0 |

Typecheck is clean in both packages. Server run: 81 of 81 tests pass. Client run: 154 of 154 tests pass. The three earlier partials (AC-5, AC-17, AC-12) and the four added items (AC-30 over-budget stored test, same-repo linked issue, single-flight generate, field caps) are all now covered by passing tests.
