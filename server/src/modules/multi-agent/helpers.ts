import type { Finding, FindingRecord, MultiAgentRunStatus } from '@devdigest/shared';
import type * as t from '../../db/schema.js';

export type FindingRow = typeof t.findings.$inferSelect;

/** Higher number = more severe. Unknown values rank below SUGGESTION. */
export function severityRank(severity: string): number {
  if (severity === 'CRITICAL') return 3;
  if (severity === 'WARNING') return 2;
  if (severity === 'SUGGESTION') return 1;
  return 0;
}

/**
 * Group status from its runs: any running -> running; all done -> done;
 * at least one done + the rest failed/cancelled -> partial; else failed
 * (including the empty list). Null/unknown statuses count as failed.
 */
export function deriveStatus(statuses: ReadonlyArray<string | null>): MultiAgentRunStatus {
  if (statuses.some((s) => s === 'running')) return 'running';
  if (statuses.length > 0 && statuses.every((s) => s === 'done')) return 'done';
  if (statuses.some((s) => s === 'done')) return 'partial';
  return 'failed';
}

/** Own row -> contract mapper (mirrors reviews' mapper; no cross-module import). */
export function toFindingRecord(row: FindingRow): FindingRecord {
  return {
    id: row.id,
    severity: row.severity as Finding['severity'],
    category: row.category as Finding['category'],
    title: row.title,
    file: row.file,
    start_line: row.startLine,
    end_line: row.endLine,
    rationale: row.rationale,
    suggestion: row.suggestion ?? null,
    confidence: row.confidence,
    kind: (row.kind as Finding['kind']) ?? 'finding',
    trifecta_components: (row.trifectaComponents as Finding['trifecta_components']) ?? null,
    evidence: null,
    review_id: row.reviewId,
    accepted_at: row.acceptedAt?.toISOString() ?? null,
    dismissed_at: row.dismissedAt?.toISOString() ?? null,
  };
}

/** Max of non-null durations; null when none. */
export function totalDuration(values: ReadonlyArray<number | null>): number | null {
  const v = values.filter((x): x is number => x !== null);
  return v.length ? Math.max(...v) : null;
}

/** Sum of non-null costs; null (never 0) when nothing is priced. */
export function totalCost(values: ReadonlyArray<number | null>): number | null {
  const v = values.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
}
