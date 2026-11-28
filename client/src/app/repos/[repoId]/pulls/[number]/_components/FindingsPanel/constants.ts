import type { FindingActionKind, Severity } from "@devdigest/shared";

/**
 * Severity levels in display order. Kept as a local literal (not
 * `Severity.options`) because the client imports `@devdigest/shared` for TYPES
 * only — a runtime import breaks the Next/webpack build (see client/INSIGHTS.md).
 * `SEVERITY_LEVELS_ARE_EXHAUSTIVE` fails `pnpm typecheck` if the contract gains
 * or loses a level.
 */
export const SEVERITY_LEVELS = ["CRITICAL", "WARNING", "SUGGESTION"] as const satisfies readonly Severity[];
type MissingLevel = Exclude<Severity, (typeof SEVERITY_LEVELS)[number]>;
export const SEVERITY_LEVELS_ARE_EXHAUSTIVE: MissingLevel extends never ? true : never = true;

/** Sort weight per severity (lower = shown first). */
export const SEVERITY_ORDER: Record<string, number> = {
  CRITICAL: 0,
  WARNING: 1,
  SUGGESTION: 2,
  INFO: 3,
};

/** Confidence below this is hidden when "hide low confidence" is on. */
export const LOW_CONFIDENCE_THRESHOLD = 0.65;

/** Keyboard shortcut → finding action. */
export const KEY_TO_ACTION: Record<string, FindingActionKind> = {
  a: "accept",
  d: "dismiss",
};
