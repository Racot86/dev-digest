import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';

export type MemoryRow = typeof t.memory.$inferSelect;

/** Existing `learning` memory created from a finding (workspace-scoped), if any. */
export async function findLearningForFinding(
  db: Db,
  workspaceId: string,
  findingId: string,
): Promise<MemoryRow | undefined> {
  const [row] = await db
    .select()
    .from(t.memory)
    .where(
      and(
        eq(t.memory.workspaceId, workspaceId),
        eq(t.memory.kind, 'learning'),
        sql`${t.memory.sources}->>'finding_id' = ${findingId}`,
      ),
    )
    .limit(1);
  return row;
}

export async function insertLearning(
  db: Db,
  values: {
    workspaceId: string;
    repoId: string | null;
    content: string;
    confidence: number | null;
    sources: Record<string, unknown>;
  },
): Promise<MemoryRow> {
  const [row] = await db
    .insert(t.memory)
    .values({
      workspaceId: values.workspaceId,
      repoId: values.repoId,
      scope: 'repo',
      kind: 'learning',
      content: values.content,
      embedding: null,
      confidence: values.confidence,
      sources: values.sources,
    })
    .returning();
  return row!;
}
