/* CiFindingsCell — per-severity counts with icons; "—" when all are zero.
   Reuses FindingsCountChips (3 contract severities only). */
import React from "react";
import { FindingsCountChips } from "@/components/FindingsCountChips";

export function CiFindingsCell({
  critical,
  warning,
  suggestion,
}: {
  critical?: number | null;
  warning?: number | null;
  suggestion?: number | null;
}) {
  const counts = { CRITICAL: critical ?? 0, WARNING: warning ?? 0, SUGGESTION: suggestion ?? 0 };
  if (counts.CRITICAL + counts.WARNING + counts.SUGGESTION === 0) {
    return <span style={{ fontSize: 12, color: "var(--text-muted)" }}>—</span>;
  }
  return <FindingsCountChips counts={counts} size={13} />;
}
