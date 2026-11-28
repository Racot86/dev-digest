/* Pure helpers for the Conventions page. */
import type { ConventionCandidate } from "@devdigest/shared";

/** `path:12-15`, `path:12`, or just `path` when the range is unknown. */
export function evidenceLabel(c: ConventionCandidate): string {
  const start = c.evidence_start_line;
  const end = c.evidence_end_line;
  if (start == null) return c.evidence_path;
  return end != null && end !== start
    ? `${c.evidence_path}:${start}-${end}`
    : `${c.evidence_path}:${start}`;
}

export function decisionCounts(list: ConventionCandidate[]) {
  let accepted = 0;
  let rejected = 0;
  for (const c of list) {
    if (c.status === "accepted") accepted++;
    else if (c.status === "rejected") rejected++;
  }
  return { accepted, rejected, pending: list.length - accepted - rejected };
}

export function confidencePercent(confidence: number): string {
  return `${Math.round(confidence * 100)}%`;
}
