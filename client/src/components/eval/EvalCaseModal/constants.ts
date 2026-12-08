import type { EvalExpectationKind, FindingCategory, Severity } from "@devdigest/shared";

export const KINDS = ["must_find", "must_not_flag"] as const satisfies readonly EvalExpectationKind[];
export const SEVERITIES = ["CRITICAL", "WARNING", "SUGGESTION"] as const satisfies readonly Severity[];
export const CATEGORIES = ["bug", "security", "perf", "style", "test"] as const satisfies readonly FindingCategory[];
