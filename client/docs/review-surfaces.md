# Where findings and cost appear (client)

## Data sources
| Hook (`src/lib/hooks/`) | Endpoint | Used by |
|---|---|---|
| `usePulls(repoId)` | `GET /repos/:id/pulls` | PR list — each `PrMeta` carries `score`, `findings`, `cost_usd` |
| `usePrReviews(prId)` | `GET /pulls/:id/reviews` (key `["reviews", prId]`) | Agent runs tab — every review with its `findings[]` |
| `usePrRuns(prId)` (key `["pr-runs", prId]`) | `GET /pulls/:id/runs` | Timeline — `RunSummary` with tokens and `cost_usd` |
| trace hooks | run trace + SSE | Trace drawer — `RunStats` with `cost_usd` |

All requests go through `src/lib/api.ts`. Nothing on these screens calls a model.

## Screens
**PR list** (`src/app/repos/[repoId]/pulls`) — `PRRow` renders:
- FINDINGS: `FindingsCountChips` (one icon + number per severity present, colours
  from `SEV`) inside a `FindingsHoverCard`; the popover lists `FindingPreview`
  cards and clicking one opens the PR with `?tab=findings&finding=<id>`.
- COST: `RunCostBadge variant="compact"`.
The grid template, the header keys and the cells in `PRRow` are three parallel
lists in `constants.ts` / `PRRow.tsx` — change them together.

**PR page → Agent runs tab** (`pulls/[number]/_components`):
- `RunHistory` (Timeline): per run, the severity chips with a "N findings in this
  run" hover preview, and `RunCostBadge variant="withTokens"` (`4,806 tok · $0.00062`).
- `ReviewRunAccordion` → `FindingsPanel`: the severity counters
  (`SeverityCounters`) and the list of `FindingCard`s. Filter state is local to
  each run's panel.
- `RunTraceDrawer` → `TraceBody`: DURATION / TOKENS / COST / FINDINGS cards.

## Shared pieces
- `src/lib/cost.ts` — `formatCost`: `null` → "—", `0` → "$0.00", otherwise about
  two significant figures with at least two decimals.
- `src/components/RunCostBadge`, `FindingsCountChips`, `FindingsHoverCard`,
  `FindingPreview` — used by both the list and the Timeline.
- Severity colours and icons always come from `SEV` in `@devdigest/ui`.

## Two different severity counters
`FindingsCountChips` (list, Timeline) hides a level with zero findings and is not
clickable. `SeverityCounters` (run body) always shows all three levels, including
`0`, and filters the list on click. They count the same way but are separate
components on purpose.

## Files changed (Smart Diff)
<!-- updated from: client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab, SmartDiffGroup, client/src/components/diff-viewer/ -->
The PR page's **Files changed** tab (`DiffTab`) is the one surface that shows findings inside the
diff. It groups files by role and renders the latest review's findings on their lines.

| Data | Source |
|---|---|
| Groups, order, group counter | `useSmartDiff(prId)` → `GET /pulls/:id/smart-diff` (key `["smart-diff", prId]`) |
| Finding cards, file dot | `usePrReviews(prId)` → `latestReviewFindings` (latest review of each agent; mirrors server `pickLatestReviews`) |

```mermaid
flowchart LR
  DT[DiffTab] -->|groups| SG[SmartDiffGroup]
  SG --> DV[DiffViewer]
  DT -->|flat order / fallback| DV
  DT -.->|DiffFindingApi.renderFinding| FC[FindingCard]
  DV --> FCard[FileCard] --> CL[CodeLine]
  CL -.->|calls renderFinding| FC
```

`DiffTab` renders `SmartDiffGroup`s (route-local) in Smart order, or one flat `DiffViewer` in
Original order or when the route data is missing/incomplete. `DiffViewer`, `FileCard` and
`CodeLine` are shared (`src/components/diff-viewer/`) and never import `app/**`: `DiffTab` passes
`FindingCard` in as the `renderFinding` callback of `DiffFindingApi`, and the shared code only
anchors each finding to its `RIGHT` line number (`findings.ts`).

Empty groups are hidden; counters appear only after a review exists and only when above zero. The
show/hide toggle defaults to visible when the PR has findings. Accept/Dismiss use
`useFindingAction`. Full behaviour and decisions: [`../specs/smart-diff.md`](../specs/smart-diff.md).
