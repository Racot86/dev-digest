import type { Severity } from "@devdigest/shared";

/** Minimum width (px) of one agent column before the grid scrolls sideways. */
export const COLUMN_MIN_WIDTH = 220;

/** Maximum agents per run (matches the server's request bound). */
export const MAX_AGENTS = 6;

/** Recent-runs list size shown in the header dropdown. */
export const RECENT_RUNS_LIMIT = 10;

/** Fixed per-column accent palette, picked by column index. */
export const AGENT_COLORS = [
  "#6366f1",
  "#14b8a6",
  "#f59e0b",
  "#ec4899",
  "#22c55e",
  "#8b5cf6",
] as const;

/** Local severity order (most severe first) typed against the API contract. */
export const SEVERITY_ORDER: Severity[] = ["CRITICAL", "WARNING", "SUGGESTION"];

/** Severity -> CSS colour token. */
export const SEVERITY_COLOR: Record<Severity, string> = {
  CRITICAL: "var(--crit)",
  WARNING: "var(--warn)",
  SUGGESTION: "var(--sugg)",
};
