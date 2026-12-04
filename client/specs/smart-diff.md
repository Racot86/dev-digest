# Smart Diff — client spec (L03 homework)
<!-- generated from: client/src/app/repos/[repoId]/pulls/[number]/_components/{DiffTab,SmartDiffGroup}, client/src/components/diff-viewer/, client/src/lib/hooks/reviews.ts, docs/plans/smart-diff.md -->

## What it does
The PR page's **Files changed** tab groups files by role (`core → tests → wiring → docs → boilerplate`) and shows the latest review's findings inside the diff: a coloured bar and label on the finding's line, the finding card under it, a dot on the file, and a per-group counter. Server side: [`server/specs/smart-diff.md`](../../server/specs/smart-diff.md). Nothing here calls a model.

## Behaviour
- Group header: role label + description, then (only after a review and only when > 0) dot + number = count of **files** with findings, then "N files". Header is sticky below the PR header (`stickyTop`, measured from `[data-sticky-header]`).
- `docs` and `boilerplate` start collapsed (`COLLAPSED_BY_DEFAULT`); other groups keep the per-file auto-expand rule.
- File card with findings: dot next to the path (distinct from the GitHub-comment counter). Line: `inset 3px` left bar + right label — CRITICAL "blocker", WARNING "warning", SUGGESTION "suggestion". Several findings on one line → the top severity.
- Findings whose line is not in the patch (or the file has no patch) go to a block at the end of the file, never dropped.
- Accept / Dismiss in the card call `useFindingAction`. A "Smart order / Original order" toggle (local state, default Smart) switches to the flat GitHub order; findings stay visible there.
- No review yet: no counters, one "Review not run yet" note.

## Decisions
- **Empty groups are hidden** by the client (`groupFiles` drops them); the server always returns five.
- **Two sources:** grouping, order and group counter come from `useSmartDiff` (`["smart-diff", prId]`, `finding_lines.length > 0`); card bodies and the file dot come from `usePrReviews`, filtered by `latestReviewFindings`. "Latest" = latest review of each agent; `latestReviewFindings` (helpers.ts) **must stay in step with the server's `pickLatestReviews`** (tie-break: newer `created_at`, then higher `id`; `null` agents share one key).
- **One visibility toggle, derived default:** `showComments = userChoice ?? (findings.length > 0)`. PRs with findings now open with comments visible; PRs without keep "hidden by default". The toggle hides finding cards and the unanchored block; bar, label and dots stay.
- **Fallback:** while the route is loading/failed, or its paths do not equal the PR's `files`, `groupFiles` returns `null` and the tab renders the flat original order. Files are never dropped.
- **Layering:** `components/diff-viewer/` is shared and imports nothing from `app/**`; `DiffTab` injects `FindingCard` through `DiffFindingApi.renderFinding`.
- **Invalidation:** `["smart-diff", prId]` is invalidated with `["reviews", prId]` in `useRunReview`, `useDeleteRun`, `useDeleteReview` and in the SSE `onRunDone` of `page.tsx`; not on accept/dismiss (they do not change which lines have findings).
- **Strings:** tab/group/toggle strings live in `messages/en/prReview.json → smartDiff`; strings owned by the shared diff viewer (line labels, file-dot title, unanchored block title) live in `messages/en/shell.json → diffViewer`, so the shared component does not read a page namespace.

## Components
| Piece | Location |
|---|---|
| Anchoring helpers, `DiffFindingApi` | `components/diff-viewer/findings.ts` |
| Line marker, card, dot | `diff-viewer/{CodeLine,FileCard}`, `UnanchoredFindings/` |
| Grouping + latest-findings helpers, role keys | `pulls/[number]/_components/DiffTab/{helpers,constants}.ts` |
| Tab, order toggle | `DiffTab/{DiffTab,OrderToggle}.tsx` |
| Group with header | `_components/SmartDiffGroup/` |
| `FindingCard` `compact` prop | meta row hidden so a collapsed card is one line |

## Tests
`diff-viewer/findings.test.ts` (anchoring), `FileCard/FileCard.test.tsx` (dot, label, unanchored, hidden toggle), `DiffTab/helpers.test.ts` (latest rule, grouping, fallback), `SmartDiffGroup.test.tsx` (collapse, counter), `DiffTab.test.tsx` (order toggle, no-review note, Accept, hide, D11 fallback), `FindingCard.test.tsx` (compact). Sticky behaviour is not testable in jsdom — checked manually.
