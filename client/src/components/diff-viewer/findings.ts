/* Review-finding support for the DiffViewer: pure anchoring helpers + the API
   shape the viewer needs. Findings anchor on the NEW side only, at start_line. */
import type React from "react";
import type { FindingRecord, Severity } from "@devdigest/shared";
import { lineKey } from "./comments";

/** What the viewer needs to render review findings inside the diff. */
export interface DiffFindingApi {
  findings: FindingRecord[];
  /** When false, finding cards are hidden (the line marker and dots stay). */
  showFindings: boolean;
  /** Injected by the page so the shared viewer never imports a route-local card. */
  renderFinding: (f: FindingRecord) => React.ReactNode;
}

/** Severity → key under `shell.diffViewer` for the right-aligned line label. */
export const LINE_LABEL_KEY = {
  CRITICAL: "lineBlocker",
  WARNING: "lineWarning",
  SUGGESTION: "lineSuggestion",
} satisfies Record<Severity, "lineBlocker" | "lineWarning" | "lineSuggestion">;

const SEVERITY_RANK = { CRITICAL: 3, WARNING: 2, SUGGESTION: 1 } satisfies Record<Severity, number>;

/** Key a finding is matched on: its first line, new side. */
export function findingKey(f: FindingRecord): string | null {
  return lineKey("RIGHT", f.start_line);
}

export function findingsForFile(findings: FindingRecord[], path: string): FindingRecord[] {
  return findings.filter((f) => f.file === path);
}

/** Split into findings that match a rendered line and ones that don't. */
export function partitionFindings(
  fileFindings: FindingRecord[],
  renderedKeys: Set<string>,
): { matched: Map<string, FindingRecord[]>; unanchored: FindingRecord[] } {
  const matched = new Map<string, FindingRecord[]>();
  const unanchored: FindingRecord[] = [];
  for (const f of fileFindings) {
    const key = findingKey(f);
    if (key && renderedKeys.has(key)) {
      const list = matched.get(key) ?? [];
      list.push(f);
      matched.set(key, list);
    } else {
      unanchored.push(f);
    }
  }
  return { matched, unanchored };
}

/** Highest severity among findings sharing a line (CRITICAL > WARNING > SUGGESTION). */
export function topSeverity(findings: FindingRecord[]): Severity {
  return findings.reduce<Severity>(
    (top, f) => (SEVERITY_RANK[f.severity] > SEVERITY_RANK[top] ? f.severity : top),
    findings[0]!.severity,
  );
}
