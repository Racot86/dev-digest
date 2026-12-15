/* Shared visual constants for the eval components. */
import type { RateKey } from "./helpers";

/** Metric colours (same palette as the trend chart legend). */
export const METRIC_COLOR: Record<RateKey, string> = {
  recall: "#3b82f6",
  precision: "#10b981",
  grounding_pass_rate: "#f59e0b",
};
