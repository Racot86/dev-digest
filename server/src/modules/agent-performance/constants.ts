/** Below this many decided findings an accept rate is flagged as a small sample. */
export const MIN_DECIDED = 5;

/** Number of most recent successful runs shown in the Stats trend. */
export const TREND_RUNS = 20;

/** Costs are summed as integers of this unit (per USD) so totals reconcile. */
export const COST_UNITS_PER_USD = 1e10;

export const ROLLING_WINDOW_MS = {
  '1d': 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
} as const;
