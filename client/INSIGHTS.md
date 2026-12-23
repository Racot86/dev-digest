# Insights — client

Non-obvious findings and gotchas for this package, so the next session does not
relearn them. Append-only — entries are captured by the `engineering-insights`
skill (`.claude/skills/engineering-insights/SKILL.md`).

## What Works

- **2026-11-28** — Deriving list filters and their counters from one pure helper keeps them in sync: `countBySeverity(confidentFindings(...))` and `visibleFindings(...)` share the same confidence filter, so a counter always equals the number of cards its level shows, with or without "Hide low confidence". Evidence: `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/helpers.ts:5`.
- **2026-11-29** — A hover popover inside the PR-list table must render in a portal with `position: fixed`: the table card has `overflow: hidden` and clips anything positioned inside it. `FindingsHoverCard` measures the anchor on open and closes on page scroll. Evidence: `client/src/components/FindingsHoverCard/FindingsHoverCard.tsx:3`.

- **2026-06-14** — `formatCost` (`src/lib/cost.ts`) distinguishes MISSING data (`null`/`undefined` → "—") from a genuine zero (`0` → "$0.00"), widens precision for sub-cent values (~2 sig figs), and trims trailing zeros to a 2dp floor ("$0.06" not "$0.060", "$0.0013" not "$0.00"). Reuse it for any per-run money display.

## What Doesn't Work

- **2026-11-28** — Do not build severity UI from `SEV` keys or `SEVERITY_ORDER`: the UI token type has four levels (incl. `INFO`) while the API contract has three, so iterating the tokens renders a level the server can never send. Iterate `SEVERITY_LEVELS` (typed against the `Severity` contract) and only *look up* colours in `SEV`. Evidence: `client/src/vendor/ui/primitives/tokens.ts:3`, `client/src/vendor/shared/contracts/findings.ts:11`, `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/constants.ts:10`.

- **2026-06-17** — The PR-list `tableCard` has `overflow: "hidden"` (`pulls/styles.ts`) which CLIPS absolutely-positioned hover popovers (`FindingsHoverCard`) opening downward from the bottom rows; upper rows render fine (matching the design). `FindingsHoverCard` is dependency-free (anchor wrapper + `position:absolute` panel) — to fully escape the card it would need a portal + `position:fixed` from the anchor's `getBoundingClientRect`. Deferred; not needed for the common case. Evidence: `client/src/components/FindingsHoverCard/`, `pulls/styles.ts:97`.

## Codebase Patterns

- **2026-11-28** — Findings reach the UI in one request: `usePrReviews(prId)` → `GET /pulls/:id/reviews` (query key `["reviews", prId]`) returns every review with its `findings[]`; the PR page hands them to `FindingsTab` → `ReviewRunAccordion` → `FindingsPanel`. Accept/dismiss invalidates that same key, so anything derived from the `findings` prop (counters, filters) refreshes without extra wiring. Evidence: `client/src/lib/hooks/reviews.ts:51`, `client/src/lib/hooks/reviews.ts:157`.
- **2026-11-28** — `blockers` in the run header is not a severity count: it is CRITICAL findings that are not dismissed, so it can be lower than the CRITICAL counter in the run body. Evidence: `client/src/app/repos/[repoId]/pulls/[number]/_components/ReviewRunAccordion/ReviewRunAccordion.tsx:56`.
- **2026-11-29** — The PR list's columns are three parallel lists that must change together: the CSS grid template `GRID`, the header keys `COLUMN_KEYS`, and the cells rendered in `PRRow`. Adding FINDINGS and COST meant one new track, one key and one cell each. Evidence: `client/src/app/repos/[repoId]/pulls/constants.ts:28`, `client/src/app/repos/[repoId]/pulls/constants.ts:43`, `client/src/app/repos/[repoId]/pulls/_components/PRRow/PRRow.tsx:72`.
- **2026-11-29** — Missing cost and zero cost are different states everywhere: `formatCost(null)` is "—" and `formatCost(0)` is "$0.00"; sub-cent amounts keep about two significant figures (`$0.00062`). Use `formatCost` / `RunCostBadge`, never `toFixed(2)`. Evidence: `client/src/lib/cost.ts:14`, `client/src/components/RunCostBadge/RunCostBadge.tsx:25`.

- **2026-06-17** — `FindingsHoverCard` renders its panel in a `createPortal(document.body)` with `position:fixed` (coords measured from the anchor's `getBoundingClientRect` on open, recomputed on resize, closed on scroll). This is the fix for the earlier `overflow:hidden` clipping limitation — the panel escapes any clipping ancestor. Because the panel is outside the anchor's subtree, BOTH the anchor and the portal panel carry the open/close mouse handlers (shared 120ms timer) so the pointer can cross the gap. Evidence: `client/src/components/FindingsHoverCard/FindingsHoverCard.tsx`.
- **2026-06-17** — Finding deep-linking: a findings popover navigates to `…/pulls/:number?tab=findings&finding=:id`. The PR-detail page reads `?finding`, forces the findings tab, and threads `focusFindingId` → `FindingsTab` (resolves finding→run, reuses the `targetRunId` open+scroll) → `ReviewRunAccordion` (opens if it owns the finding) → `FindingsPanel` (scrolls to `[data-finding-id]` + `defaultExpanded`). A finding's file:line link opens the PR's Files tab (`githubPrFilesUrl`), not the standalone blob. Evidence: `pulls/[number]/page.tsx`, `FindingsTab`, `ReviewRunAccordion`, `FindingsPanel`.

- **2026-06-18** — `BarChart2` and `GripVertical` do NOT exist in the `@devdigest/ui` icon registry. Use `BarChart` for charts and a unicode character (e.g. `⠿`) for drag handles. Always verify icon names against `client/src/vendor/ui/icons.tsx` before using them — a wrong name silently renders nothing because Icon is a proxy object.
- **2026-06-18** — The `AgentEditor` tab system has TWO places to update: `TABS` constant in `AgentEditor/constants.ts` (controls the tab bar) and `VALID_TABS` array in `agents/[id]/page.tsx` (validates the `?tab=` URL param). Both must be kept in sync when adding a tab — missing VALID_TABS causes the new tab to silently redirect to `config`. Evidence: `client/src/app/agents/[id]/_components/AgentEditor/constants.ts`, `client/src/app/agents/[id]/page.tsx:15`.

- **2026-06-14** — Cross-route shared components live in `src/components/<Name>/` with an `index.ts` barrel, imported via `@/components/<Name>` (e.g. `RunCostBadge`, `diff-viewer`). Vendored UI primitives (`Badge`, `CircularScore`) live in `src/vendor/ui` under `@devdigest/ui` — different home. Evidence: `client/src/components/RunCostBadge/`.
- **2026-06-14** — The PR-list table is driven by two parallel constants that MUST stay length-aligned: `COLUMN_KEYS` (header keys + order) and `GRID` (CSS grid-template tracks). Adding a column = add to both AND render a matching cell in `PRRow.tsx`, else header/cells misalign silently. Evidence: `client/src/app/repos/[repoId]/pulls/constants.ts`.
- **2026-06-14** — i18n has only the `en` locale (`client/messages/en/`); new UI strings need a key under the right namespace file (e.g. `prReview.json`, `runs.json`) read via `useTranslations("<ns>")`. A missing key renders the raw key, not an error.

- **2026-11-28** — A repo-scoped sidebar entry needs only one line in `NAV` with a `:repoId` href; the shell fills the id from the active repo and `activeKeyFor` already maps any path containing `/conventions` to the `conventions` key. Evidence: `client/src/vendor/ui/nav.ts:33`, `client/src/components/app-shell/helpers.ts:31`.

- **2026-12-06** — The Files-changed deep link is a two-sided attribute contract: `FileCard` writes `data-diff-file={path}` on its root and `CodeLine` writes `data-diff-line={newNo}` on add/ctx rows only (deleted rows have none), and `useDiffTarget` reads exactly those. Renaming either attribute silently turns every deep link into a no-op (unknown file is deliberately not an error). Evidence: `client/src/components/diff-viewer/FileCard/FileCard.tsx:99`, `client/src/components/diff-viewer/CodeLine/CodeLine.tsx:56`.
- **2026-12-06** — The vendored `Skeleton` and `Button` accept no `aria-busy`, so the PR Brief card puts `aria-busy` on the wrapper `<div>` around the skeleton + content and adds an `sr-only` `role="status"` text; tests find it with `document.querySelector('[aria-busy="true"]')`. Evidence: `client/src/app/repos/[repoId]/pulls/[number]/_components/PrBriefCard/PrBriefCard.tsx:36`.

- **2026-12-08** — Eval UI: the `@/components/eval` barrel does NOT export `EvalCaseModal`; import it from `@/components/eval/EvalCaseModal`. The Evals tab and `/eval/[agentId]` share run-start/polling (`useRunControl`) and history + drawer + compare (`RunHistorySection`) from `src/app/eval/_components/`; the `?case=` deep link is read in `agents/[id]/page.tsx` and passed down as `caseId`. Evidence: `client/src/components/eval/index.ts:1`, `client/src/app/eval/_components/useRunControl.ts:1`, `client/src/app/agents/[id]/page.tsx:15`.
- **2026-12-10** — Runtime helpers/constants of a shared contract (e.g. `PROJECT_CONTEXT_TOKEN_BUDGET`, `groupPathsByKind`) are imported from the contract file itself (`@/vendor/shared/contracts/project-context`, which only imports `zod`), never from the `@devdigest/shared` barrel, so the barrel's `.js` re-exports stay out of the Next build. Evidence: `client/src/components/ContextBudgetWarning/ContextBudgetWarning.tsx:8`.

## Tool & Library Notes

- **2026-12-23** — The vendored `Donut` prints values with `toFixed(2)`, so sub-cent costs read `$0.00`. For money use `BarRow` with `suffix={formatCost(x)}`. Evidence: `client/src/vendor/ui/charts/Donut.tsx:50`, `client/src/components/performance/CostBars.tsx:19`.

- **2026-11-28** — In RTL tests the vendored `Toggle` is reachable as `getByRole("switch")` (it has no accessible name), and component tests render inside `NextIntlClientProvider` fed with the real `messages/en/*.json`, so assertions use the shipped strings. Evidence: `client/src/vendor/ui/primitives/Toggle.tsx:15`, `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/FindingsPanel.test.tsx:40`.

- **2026-11-28** — The vendored `Textarea` forwards no extra props and `FormField`'s `<label>` has no `htmlFor`, so a textarea inside a `FormField` has no accessible name: RTL cannot `getByLabelText` it (tests fall back to `getByDisplayValue`). `TextInput` does forward `aria-label`. Evidence: `client/src/vendor/ui/kit/Textarea.tsx:4`, `client/src/vendor/ui/kit/FormField.tsx:19`.
- **2026-11-28** — `vitest run "src/app/repos/[repoId]/…"` finds no tests: the brackets are treated as a glob character class. Filter by file name instead (`vitest run ConventionsView`).
- **2026-12-04** — `@testing-library/user-event` is NOT installed (and lockfiles are off-limits), so component tests drive interaction with `fireEvent`; importing `userEvent` fails at transform time with an import-resolution error. Evidence: `client/node_modules/@testing-library/` holds only dom, jest-dom, react; tests use `fireEvent` (`client/src/components/diff-viewer/FileCard/FileCard.test.tsx:1`).

- **2026-12-06** — jsdom implements neither `Element.prototype.scrollIntoView` nor `CSS.escape`. Tests of the deep link assign a recording `scrollIntoView` on the prototype in `beforeEach` (capturing `this`, so the test can assert WHICH element was scrolled), and `useDiffTarget` finds the file card by comparing `el.dataset.diffFile` instead of building an attribute selector. Evidence: `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/useDiffTarget.ts:14`, `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.test.tsx:80`.
- **2026-12-06** — `fireEvent.keyDown(button, { key: "Enter" })` does NOT click a native `<button>` in jsdom (browsers synthesise the click, jsdom does not). Keyboard activation of the risk toggle is therefore asserted by checking the element is a real `<button>` with `aria-expanded`, plus the click path. Evidence: `client/src/app/repos/[repoId]/pulls/[number]/_components/PrBriefCard/RiskList.tsx:37`.

## Recurring Errors & Fixes

- **2026-11-28** — Importing a runtime VALUE from `@devdigest/shared` in client code (e.g. the `Severity` Zod enum for `Severity.options`) passes `pnpm test` and `pnpm typecheck` but breaks the Next/webpack build with "Module not found: Can't resolve './contracts/findings.js'": the vendored barrel re-exports with `.js` extensions, which only vitest/tsc resolve. Every existing client import of it is `import type` (erased at build). Fix: import types only and keep runtime literals local, typed with `satisfies` + an exhaustiveness check. Evidence: `client/src/vendor/shared/index.ts:17`, `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/constants.ts:10`.
- **2026-11-28** — React logs "Updating a style property during rerender (borderColor) when a conflicting property is set (borderLeftColor)" (shown as a Next dev-overlay issue) when a style object mixes the `borderColor` shorthand with a side longhand and one of them changes between renders. `FindingCard` did this on every focus change; fixed by using per-side longhands only. Evidence: `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/styles.ts:10`.

- **2026-11-28** — A mutation answer that fills form fields (`onSuccess: setBody(...)`) overwrites whatever the user typed while the request was in flight. In `CreateSkillModal` the fields are not rendered / are disabled while the draft request is pending. Evidence: `client/src/app/repos/[repoId]/conventions/_components/CreateSkillModal/CreateSkillModal.tsx:39`.

## Session Notes

### 2026-11-28 — severity counters on a review run (L01 homework)
- Added `SeverityCounters` above the card list in `FindingsPanel`; filter state is local to each run's panel, so runs filter independently.
- Counters are computed after the confidence filter and before the severity filter (numbers match the cards; they do not collapse to one level when a filter is active).
- A level with no findings renders `0` and is disabled unless it is the active one, so a filter can always be cleared.
- No server change: no route, migration, query or model call.
- Tests and typecheck were green while the dev build was broken (runtime import from `@devdigest/shared`) — only clicking through the real app caught it.
### 2026-11-29 — cost and findings on the list, Timeline and Trace drawer (L01 lab, after mentor review)
- The first submission skipped the lab's own feature; the mentor sent it back. Added COST and FINDINGS columns to the PR list, cost and severity chips to the Timeline, a COST card to the Trace drawer.
- The list chips (`FindingsCountChips`) hide empty levels and are not clickable; the run-body counters (`SeverityCounters`) show `0` and filter. Kept as two components.
- Checked in the running app on demo PR #4: list shows `2 critical · 1 warning` and `$0.00062`, Timeline shows `4,806 tok · $0.00062`, Trace drawer shows COST `$0.00062`; the older unpriced run shows "—".

### 2026-06-18
- Built Skills UI (L02): `lib/hooks/skills.ts`, `/skills` page + SkillsListView + SkillCard + ImportDrawer, `/skills/[id]` + SkillEditor with Config/Preview/Versions/Stats tabs, AgentEditor SkillsTab (HTML5 DnD reorder, checkbox link/unlink), nav SKILLS LAB section, i18n keys.
- Skills tab added to AgentEditor — both `constants.ts` (TABS) and `page.tsx` (VALID_TABS) updated.

### 2026-11-28 — Conventions page (L02 homework)
- Added `/repos/:repoId/conventions`: run / re-scan, candidate cards (rule, GitHub evidence link, confidence, accept / reject / edit), create-skill modal over accepted candidates only.
- The skill draft is built on the server; the modal only edits it. Narrowing the selection is what makes several skills from one scan possible.

### 2026-12-04 — Smart Diff (L03 homework)
- Two `next dev` processes started from the same `client/` folder share one `.next` build folder: whichever recompiles last wins, including its inlined `NEXT_PUBLIC_API_BASE`. Symptom: the page on :3000 suddenly calls the other process's API port and the CSP blocks it. Run a second copy from a separate worktree, never from the same folder.
- The shared diff viewer (`src/components/diff-viewer/`) reads only the `shell.diffViewer` messages and gets the finding card through `DiffFindingApi.renderFinding`; it must not import route-local components or a page's message namespace.
- `DiffTab/helpers.ts → latestReviewFindings` mirrors the server's `_shared/latest-reviews.ts → pickLatestReviews`. The group counter comes from the server, the file dot and cards from the client copy, so the two must change together.

## Open Questions

- The homework text asks an empty level to show `0`, while the reference screenshot hides it. Implemented `0` (text wins); switch to hiding if the mentor prefers the screenshot.

### 2026-12-08 — Eval Pipeline: correction to the eval entry above
- The `@/components/eval` barrel **does** export `EvalCaseModal` (`src/components/eval/index.ts:9`), and `useRunControl` / `RunHistorySection` live in `src/components/eval/`, not `src/app/eval/_components/` — they were moved there so the AgentEditor Evals tab and the `/eval/[agentId]` page share them without a cross-route import.
- Dialog key hooks (`RunDetailDrawer/useDialogKeys.ts`) must keep `onClose` in a ref: callers pass inline arrows, and the 3 s run-status poll re-renders the parent, so an `[ref, onClose]` effect would re-run and pull focus back to the first control every poll.
