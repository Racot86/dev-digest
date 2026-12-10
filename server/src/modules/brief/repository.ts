import { and, asc, eq } from 'drizzle-orm';
import type { Intent } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import { parseHunkRanges } from './hunk-ranges.js';
import type { BriefPr } from './types.js';

/**
 * Brief persistence. `pr_brief` / `pr_intent` / `pr_files` carry no `workspace_id`,
 * so every function first proves the PR belongs to the workspace (404 = `null`/`false`).
 * `pr_files.patch` is read only inside `loadBriefPr`, reduced to new-side line ranges from its
 * `@@` hunk headers (`parseHunkRanges`), and dropped before returning: no patch text, and no
 * hunk body, ever leaves this file.
 */

async function prInWorkspace(db: Db, workspaceId: string, prId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: t.pullRequests.id })
    .from(t.pullRequests)
    .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
  return Boolean(row);
}

/** PR + repo coordinates + changed files (churn + changed line ranges; no patch text). Null when the PR is not in the workspace. */
export async function loadBriefPr(db: Db, workspaceId: string, prId: string): Promise<BriefPr | null> {
  const [row] = await db
    .select({
      id: t.pullRequests.id,
      repoId: t.pullRequests.repoId,
      title: t.pullRequests.title,
      body: t.pullRequests.body,
      headSha: t.pullRequests.headSha,
      owner: t.repos.owner,
      name: t.repos.name,
    })
    .from(t.pullRequests)
    .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
    .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
  if (!row) return null;

  const files = await db
    .select({
      path: t.prFiles.path,
      additions: t.prFiles.additions,
      deletions: t.prFiles.deletions,
      patch: t.prFiles.patch,
    })
    .from(t.prFiles)
    .where(eq(t.prFiles.prId, prId))
    .orderBy(asc(t.prFiles.path));

  return {
    ...row,
    files: files.map(({ patch, ...f }) => ({ ...f, ranges: parseHunkRanges(patch) })),
  };
}

/** Raw stored brief JSON (unvalidated — the caller parses it), or null when none / PR out of scope. */
export async function getBriefJson(db: Db, workspaceId: string, prId: string): Promise<unknown | null> {
  const [row] = await db
    .select({ json: t.prBrief.json })
    .from(t.prBrief)
    .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.prBrief.prId))
    .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.prBrief.prId, prId)));
  return row?.json ?? null;
}

/** Insert or replace the cached brief. Returns false (writes nothing) when the PR is out of scope. */
export async function upsertBrief(
  db: Db,
  workspaceId: string,
  prId: string,
  json: unknown,
): Promise<boolean> {
  if (!(await prInWorkspace(db, workspaceId, prId))) return false;
  await db
    .insert(t.prBrief)
    .values({ prId, json })
    .onConflictDoUpdate({ target: t.prBrief.prId, set: { json } });
  return true;
}

/** The intent already stored for the PR (never computed here), or null. */
export async function getStoredIntent(db: Db, workspaceId: string, prId: string): Promise<Intent | null> {
  const [row] = await db
    .select({
      intent: t.prIntent.intent,
      inScope: t.prIntent.inScope,
      outOfScope: t.prIntent.outOfScope,
      missingContext: t.prIntent.missingContext,
    })
    .from(t.prIntent)
    .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.prIntent.prId))
    .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.prIntent.prId, prId)));
  if (!row) return null;
  return {
    intent: row.intent,
    in_scope: row.inScope,
    out_of_scope: row.outOfScope,
    ...(row.missingContext.length > 0 ? { missing_context: row.missingContext } : {}),
  };
}
