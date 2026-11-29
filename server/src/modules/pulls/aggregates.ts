/**
 * Pure per-PR aggregates for the PR list (`GET /repos/:id/pulls`).
 *
 * Both are computed on read from rows the route already selected, so they stay
 * unit-testable without Postgres:
 *   - FINDINGS = the findings of the LATEST review of EACH agent on the PR. An
 *     agent that was re-run replaces its own earlier result instead of doubling
 *     the count; agents that ran once keep contributing. Accepted and dismissed
 *     findings are included: the list shows what the review found, the PR page
 *     is where triage state lives.
 *   - COST = the sum over ALL successful, priced runs of the PR — what reviewing
 *     this PR has cost so far, re-runs included.
 */

export interface ReviewAggRow {
  id: string;
  prId: string;
  /** null for reviews stored without an agent; grouped together per PR. */
  agentId: string | null;
  score: number | null;
  createdAt: Date | null;
}

export interface LatestReviews {
  /** Newest review of the PR (any agent) — feeds the score ring. */
  latestByPr: Map<string, { score: number | null }>;
  /** review id → PR id, for the newest review of every (PR, agent) pair. */
  prByReviewId: Map<string, string>;
}

const ts = (d: Date | null): number => (d ? d.getTime() : 0);

/** Pick the newest review per PR and the newest review per (PR, agent). */
export function pickLatestReviews(rows: ReadonlyArray<ReviewAggRow>): LatestReviews {
  // Tie-break on id so two reviews created in the same millisecond (parallel
  // agents) always resolve the same way, whatever order the query returned.
  const newestFirst = [...rows].sort(
    (a, b) => ts(b.createdAt) - ts(a.createdAt) || b.id.localeCompare(a.id),
  );
  const latestByPr = new Map<string, { score: number | null }>();
  const prByReviewId = new Map<string, string>();
  const seenAgents = new Set<string>();
  for (const rv of newestFirst) {
    if (!latestByPr.has(rv.prId)) latestByPr.set(rv.prId, { score: rv.score });
    const key = `${rv.prId}:${rv.agentId ?? ''}`;
    if (seenAgents.has(key)) continue;
    seenAgents.add(key);
    prByReviewId.set(rv.id, rv.prId);
  }
  return { latestByPr, prByReviewId };
}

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
