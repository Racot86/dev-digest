# Stale pull requests

`findStalePulls(pulls, staleAfter)` returns the pull requests that had no activity
for longer than `staleAfter` (default `14d`), oldest first. `staleLabel` builds the
badge text shown in the list.

Durations use the `ms` format: `36h`, `14d`, `2w`.
