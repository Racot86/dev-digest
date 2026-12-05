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

## Re-sync
Button calls `useResyncRepoIntel(repoId)` (`POST /repos/:id/resync`, 202, async job). On success: refetch and poll
the blast every `BLAST_POLL_MS` (3000, hook file) while still degraded, at most `BLAST_POLL_MAX_MS` (90 000, `constants.ts`).
The button shows `resyncing` and is disabled while the mutation or polling is active; failure shows `resyncFailed`.

## Strings
All from `messages/en/blast.json` (`useTranslations("blast")`); counts use ICU plurals (`stat.*`, `callerCount`, `noDownstream`).

## Tests
`helpers.test.ts` (href incl. encoding and null cases, stat order, derived stats, reason fallback), `BlastRadiusView.test.tsx`
(happy path, empty, degraded + re-sync), `BlastRadiusCard.test.tsx` (loading, error). Interaction uses `fireEvent` (no user-event).

## Verified
Pending: end-to-end check (T-B7) with a real PR.
