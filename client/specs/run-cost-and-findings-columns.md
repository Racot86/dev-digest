# Spec — run cost and findings on the review surfaces (L01 lab)

## Problem
To learn what a PR's review found or cost you had to open the PR and read every
run. The list and the Timeline should answer that at a glance.

## Screens
1. **PR list** — two columns:
   - FINDINGS: per-severity icon + count for the PR; hovering shows a preview of
     the findings; "—" when the PR has none.
   - COST: total cost of the PR's successful runs; "—" when unknown.
2. **Timeline** (PR page → Agent runs) — each settled run shows its severity chips
   with an "N findings in this run" preview on hover, and `tokens · cost` next to
   the time.
3. **Trace drawer** — a COST card next to DURATION / TOKENS / FINDINGS.

## Rules
- Missing cost renders "—", never "$0.00"; a real zero renders "$0.00".
- Small amounts keep about two significant figures (`$0.00062`), never round to 0.
- Severity colours and icons come from `SEV`; no local palette.
- Counts are derived on the client from the findings the server sent.
- Hovering or clicking in these surfaces sends no request and calls no model.
- Labels live in `messages/en/prReview.json` and `messages/en/runs.json`.

## Acceptance
- A PR with a priced run shows a dollar amount in the list, in its Timeline row
  and in the run's Trace drawer; an old, unpriced run shows "—".
- The FINDINGS cell matches the latest run of each agent on that PR.
- Clicking a finding in a preview opens the PR on the Agent runs tab with that
  finding focused.

## Tests
`src/lib/cost.test.ts`, `PRRow.test.tsx`, `RunHistory.test.tsx`,
`RunTraceDrawer.test.tsx`, `FindingsCountChips.test.tsx`,
`FindingsHoverCard.test.tsx`, `FindingPreview.test.tsx`.
