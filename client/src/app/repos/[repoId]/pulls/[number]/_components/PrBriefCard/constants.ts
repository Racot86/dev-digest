import type { IconName } from "@devdigest/ui";
import type { BriefMissingReason, RiskSeverity } from "@devdigest/shared";

/** Display order: most severe first. Runtime literal kept local (contract imports are type-only). */
export const SEVERITY_ORDER = ["high", "medium", "low"] as const satisfies readonly RiskSeverity[];

/** Severity -> existing design tokens + icon. Severity is always also shown as a text label. */
export const SEVERITY_META = {
  high: { color: "var(--crit)", bg: "var(--crit-bg)", icon: "AlertOctagon" },
  medium: { color: "var(--warn)", bg: "var(--warn-bg)", icon: "AlertTriangle" },
  low: { color: "var(--sugg)", bg: "var(--sugg-bg)", icon: "Lightbulb" },
} as const satisfies Record<RiskSeverity, { color: string; bg: string; icon: IconName }>;

/** Brief missing-context sources that have a translation; others are rendered as the raw path. */
export const KNOWN_MISSING_SOURCES = ["intent", "blast", "specs", "linked_issue", "over_budget"] as const;

export const MISSING_REASONS = [
  "not_stored",
  "no_data",
  "none_attached",
  "clone_absent",
  "not_found",
  "unreadable",
  "blocked",
  "no_linked_issue",
  "unresolvable",
  "truncated",
] as const satisfies readonly BriefMissingReason[];
