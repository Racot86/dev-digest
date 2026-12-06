/**
 * Pure "latest review" selection shared by `pulls` (list aggregates) and
 * `smart-diff` (finding lines): the newest review of the PR and the newest
 * review of each (PR, agent) pair, so a re-run replaces its own earlier result.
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
