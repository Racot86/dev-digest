import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';

export interface BlastInputs {
  repoId: string;
  changedFiles: string[];
}

/**
 * Load what the blast route needs for one PR, scoped to the workspace: the repo id
 * and the changed file paths (`pr_files`, written by `GET /pulls/:id`).
 * Returns null when the PR is not in the workspace.
 */
export async function loadBlastInputs(
  db: Db,
  workspaceId: string,
  prId: string,
): Promise<BlastInputs | null> {
  const [pr] = await db
    .select({ repoId: t.pullRequests.repoId })
    .from(t.pullRequests)
    .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
  if (!pr) return null;

  const files = await db
    .select({ path: t.prFiles.path })
    .from(t.prFiles)
    .where(eq(t.prFiles.prId, prId))
    .orderBy(asc(t.prFiles.path));

  return { repoId: pr.repoId, changedFiles: files.map((f) => f.path) };
}
