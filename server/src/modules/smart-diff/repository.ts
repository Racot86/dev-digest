import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import { pickLatestReviews } from '../_shared/latest-reviews.js';
import type { SmartDiffFileInput, SmartDiffFindingInput } from './build.js';

export interface SmartDiffInputs {
  files: SmartDiffFileInput[];
  findings: SmartDiffFindingInput[];
}

/**
 * Load what the pure builder needs for one PR, scoped to the workspace.
 * Findings = those of the LATEST review of EACH agent (`pickLatestReviews`,
 * the same rule as the PR list). Returns null when the PR is not in the workspace.
 */
export async function loadSmartDiffInputs(
  db: Db,
  workspaceId: string,
  prId: string,
): Promise<SmartDiffInputs | null> {
  const [pr] = await db
    .select({ id: t.pullRequests.id })
    .from(t.pullRequests)
    .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
  if (!pr) return null;

  const files = await db
    .select({
      path: t.prFiles.path,
      additions: t.prFiles.additions,
      deletions: t.prFiles.deletions,
    })
    .from(t.prFiles)
    .where(eq(t.prFiles.prId, prId))
    .orderBy(asc(t.prFiles.path));

  const reviewRows = await db
    .select({
      id: t.reviews.id,
      prId: t.reviews.prId,
      agentId: t.reviews.agentId,
      score: t.reviews.score,
      createdAt: t.reviews.createdAt,
    })
    .from(t.reviews)
    .where(
      and(
        eq(t.reviews.workspaceId, workspaceId),
        eq(t.reviews.prId, prId),
        eq(t.reviews.kind, 'review'),
      ),
    );

  const reviewIds = [...pickLatestReviews(reviewRows).prByReviewId.keys()];
  if (reviewIds.length === 0) return { files, findings: [] };

  const rows = await db
    .select({ file: t.findings.file, startLine: t.findings.startLine })
    .from(t.findings)
    .where(inArray(t.findings.reviewId, reviewIds));

  return { files, findings: rows.map((r) => ({ file: r.file, start_line: r.startLine })) };
}
