/**
 * Pure per-PR aggregates for the PR list (`GET /repos/:id/pulls`).
 *
 * Both are computed on read from rows the route already selected, so they stay
 * unit-testable without Postgres:
 *   - FINDINGS = see `_shared/latest-reviews.ts` (latest review of EACH agent). An
 *     agent that was re-run replaces its own earlier result instead of doubling
 *     the count; agents that ran once keep contributing. Accepted and dismissed
 *     findings are included: the list shows what the review found, the PR page
 *     is where triage state lives.
 *   - COST = the sum over ALL successful, priced runs of the PR — what reviewing
 *     this PR has cost so far, re-runs included.
 */

export interface RunCostRow {
  prId: string | null;
  costUsd: number | null;
}

/**
 * Sum the cost of every priced run per PR. Callers pass only successful runs.
 * A PR with no priced run is absent from the map (the UI shows "—", not "$0").
 */
export function sumCostByPr(rows: ReadonlyArray<RunCostRow>): Map<string, number> {
  const costByPr = new Map<string, number>();
  for (const r of rows) {
    if (!r.prId || r.costUsd == null) continue;
    costByPr.set(r.prId, (costByPr.get(r.prId) ?? 0) + r.costUsd);
  }
  return costByPr;
}
