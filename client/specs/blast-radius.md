# Blast radius card (PR Overview)

Shows what a PR's changed symbols can reach: callers, HTTP endpoints, cron jobs. Data: `GET /pulls/:id/blast`
(`BlastRadius`, always with `stats`, `limits`, `degraded`; `reason` iff degraded). No model call on the client or server path.

## Where
`pulls/[number]/_components/BlastRadiusCard/` (container `BlastRadiusCard` -> presentational `BlastRadiusView`
-> `BlastSymbolRow`, `DegradedBadge`; `helpers.ts`, `constants.ts`, `styles.ts`). Rendered by `OverviewTab` next to
`IntentCard` (CSS grid `auto-fit, minmax(380px, 1fr)`: two columns when wide, stacked when narrow), above the PR description.
Hook: `lib/hooks/blast.ts` `useBlastRadius(prId, { poll })`, query key `["blast", prId]`.

## Layout
- Header `BLAST RADIUS`; summary row of four stats (icon + bold number + ICU-plural label): symbols, callers, endpoints, crons.
- One collapsible row per `downstream` entry, in SERVER order (the client never re-sorts; server sorts by rank desc, callers desc, name asc).
  Row: chevron, code icon, `name()` mono bold, `in {file}`, `N callers` right-aligned. First row open, rest collapsed (`aria-expanded`).
- Body: callers as `↳ file:line` links (GitHub blob at the PR head sha + `#L{line}`, `target=_blank rel="noopener noreferrer"`;
  plain text when repo full name or head sha is missing), then endpoint chips (accent tint, globe), then cron chips in a
  separate group (warn tint, clock). Empty groups are not rendered.
- `unattributed_endpoints` (degraded ripgrep path) render as a separate chip block.
- Footnote "Up to {max} callers per symbol" from `limits.max_callers_per_symbol` — the client hard-codes no limits.

## States
| State | UI |
|---|---|
| loading | `role=status`, skeleton + `loading` text |
| error | `role=alert`, `error` text, Retry (`refetch`) |
| no callers | `noDownstream` text (count = changed symbols), no badge |
| degraded | SEPARATE badge `degradedBadge` + reason text (`reason.*`, fallback `no_data`) + "Re-sync index" button |

## Re-sync and polling
Button calls `useResyncRepoIntel(repoId)` (`POST /repos/:id/resync`, 202, async job). On success the card invalidates
`["blast"]` and polls every `BLAST_POLL_MS` (3000, `lib/hooks/blast.ts`) with a ceiling of `BLAST_POLL_MAX_MS` (90 000, `constants.ts`).
Polling stops as soon as the answer is not degraded OR its `reason` cannot be cured by a re-index
(`BLAST_UNCURABLE_REASONS`: `no_changed_files`, `flag_off`, `repo_too_large`; see `isCurableDegraded` / `blastPollInterval`).
The button is hidden for `no_changed_files` and `flag_off`. If polling ended and the answer is still degraded after a
re-sync, `resyncStillDegraded` is shown instead of silently re-enabling the button. The button shows `resyncing` and is disabled
while the mutation or polling is active; failure shows `resyncFailed`.
`stats` is never re-derived on the client: a missing `stats` reads as zeros (the server always sends it). Stat keys are typed
against the `stat.*` keys of `blast.json` at compile time (`helpers.ts`).

## Tree / Graph toggle
Header row: summary stats left, segmented `Tree | Graph` toggle right (`ViewToggle`, same look as the Files tab `OrderToggle`,
`aria-pressed`). Tree = the collapsible list above. Graph = inline SVG (`BlastGraph`, no library), three columns left to right:
changed symbols (accent) -> callers (neutral, labelled with the function name, `<title>` = `file:line`, each a GitHub line link) ->
endpoints (blue tint, pill) and crons (warn/orange tint, pill). Edges are cubic curves symbol->caller and symbol->endpoint/cron;
an endpoint/cron shared by several symbols is ONE node with several edges. Layout is the pure `graphLayout(data)` (`graphLayout.ts`):
deterministic, server order kept, evenly spaced rows, SVG height from the tallest column, horizontal scroll inside the card when narrow,
long labels cut with an ellipsis (full text in `<title>`). Caps in `constants.ts` (`GRAPH_MAX_SYMBOLS` 8, `GRAPH_MAX_CALLERS_PER_SYMBOL` 6);
when capped, `graph.moreInTree` ("+N more in tree view"). Empty -> `graph.empty`; `aria-label` = `graph.ariaLabel`. Colours only via CSS variables.

## Prior PRs touching these files
Accordion at the bottom of the card behind a divider (`PriorPrsAccordion`): history icon, `prior.title`, count badge, chevron; collapsed by default.
Data: `usePrHistory(prId, enabled)` -> `GET /pulls/:id/history` (`PrHistory`), key `["pr-history", prId]`, `retry: false`, fetched when the card mounts
so the badge shows the count. Row: `#n` (link to the GitHub PR, new tab), title, author, merged date (`Intl`, locale, UTC), `notes`, overlapping files in mono.
Loading shows "..."; an error or an empty list is one muted line (`prior.empty`) — a failing/404 route never breaks the card.

## Strings
All from `messages/en/blast.json` (`useTranslations("blast")`); counts use ICU plurals (`stat.*`, `callerCount`, `noDownstream`).

## Tests
`helpers.test.ts` (href, stat order, zero fallback, `canResync`, date format, stat/message key sync, reason fallback),
`graphLayout.test.ts` (columns, shared sinks, caps, empty, truncation), `lib/hooks/blast.test.ts` (polling stop conditions),
`BlastRadiusView.test.tsx` (happy path, empty, degraded + re-sync, Tree/Graph toggle, hidden re-sync, still-degraded message),
`PriorPrsAccordion.test.tsx` (rows, empty), `BlastRadiusCard.test.tsx` (loading, error, history error). Interaction uses `fireEvent` (no user-event).

## Verified
Pending: end-to-end check (T-B7) with a real PR.
