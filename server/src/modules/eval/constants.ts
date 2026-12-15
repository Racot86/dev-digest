/** Eval pipeline constants (no I/O). */

/** Fixed task text sent to the review engine; case name / notes never reach the model. */
export const EVAL_TASK_TEXT = 'Review the following pull request diff.';

/** Max points returned in `EvalAgentSummary.trend`. */
export const TREND_POINTS = 50;

/** Sparkline points per agent on the dashboard. */
export const SPARKLINE_POINTS = 10;

/** Recent runs shown on the dashboard (all agents). */
export const DASHBOARD_RECENT_RUNS = 20;

/** Max active cases per run. */
export const MAX_CASES_PER_RUN = 100;

/** Concurrent cases within a run. */
export const EVAL_CONCURRENCY = 2;

/** Per-case timeout (the provider call is not cancelled; late completion is ignored). */
export const CASE_TIMEOUT_MS = 120_000;

/** Run starts per minute per workspace. */
export const RUN_START_LIMIT_PER_MIN = 5;

/** Dry-run case trials per minute per workspace. */
export const TRY_LIMIT_PER_MIN = 10;

/** Full-PR snapshot limits (UTF-8 bytes / changed lines). */
export const MAX_DIFF_BYTES = 524_288;
export const MAX_CHANGED_LINES = 2000;

/** Run `error` reason for runs found `running`/`queued` on boot. */
export const INTERRUPTED_ERROR = 'interrupted';

/** Process-wide cap on concurrently executing runs; extra runs wait in `queued`. */
export const MAX_CONCURRENT_RUNS = 2;

/** Fixed, non-sensitive reasons stored in `run.error` / `result.error` (raw messages are logged only). */
export const EVAL_ERROR = {
  providerError: 'provider_error',
  timeout: 'timeout',
  internalError: 'internal_error',
  missingApiKey: 'missing_api_key',
} as const;

/** Run-list cursor: `<postgres timestamptz text>|<uuid>` (see `EvalRepository.listRuns`). */
export const RUN_CURSOR_RE =
  /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])[T ]([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)\|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
