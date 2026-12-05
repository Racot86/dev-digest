/** How many recent merged PRs are inspected for file overlap. */
export const HISTORY_SCAN_LIMIT = 15;
/** Max items returned by `GET /pulls/:id/history`. */
export const HISTORY_MAX_ITEMS = 5;
/** In-memory answer cache lifetime per (repo, PR head sha). */
export const HISTORY_CACHE_TTL_MS = 10 * 60 * 1000;
/** Upper bound of cached answers (oldest evicted first). */
export const HISTORY_CACHE_MAX_ENTRIES = 200;

/** Parallel GitHub "files of PR" calls while scanning history. */
export const HISTORY_FETCH_CONCURRENCY = 4;
