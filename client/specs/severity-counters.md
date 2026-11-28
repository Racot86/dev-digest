# Spec — severity counters on a review run (L01 homework)

## Problem
On the PR page → **Agent runs** tab, each run expands into a list of finding cards.
To learn how many are critical you have to scroll and count by eye.

## Task
In the body of an expanded run, above the card list, show one counter per severity
level (`3 CRITICAL · 5 WARNING · 2 SUGGESTION`). Clicking a level keeps only that
level's findings in this run's list; clicking it again restores the full list.

## Acceptance
- Counters for the three contract levels (`Severity` in `@devdigest/shared`) are visible in an expanded run.
- Each number equals the number of cards of that level in this run's list.
- Click on a level → only that level's findings; click again → full list. One active level at a time.
- The active level is highlighted with its own `SEV` colour, the others dimmed; state is readable without hover.
- Works together with *Hide low confidence* (both conditions must hold).
- A level with no findings shows `0`; filters that leave nothing fall back to the existing empty state.
- Computed on the client from findings already loaded by `usePrReviews` — no request, no model call.

## Out of scope
New route, new table/migration, new query, model calls, the PR-list *Findings* column,
the Timeline icons, the `blockers` number in the run header, `FindingCard`.

## Where
`client/src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/` —
`helpers.ts` (`countBySeverity`, `visibleFindings`), `SeverityCounters.tsx`, `FindingsPanel.tsx`;
labels in `client/messages/en/prReview.json` (`panel.severityCount.*`).
