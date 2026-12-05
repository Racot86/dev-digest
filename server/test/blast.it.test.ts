/**
 * loadBlastInputs against real Postgres: workspace scoping and file paths.
 * Gated on Docker like the other integration tests.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { loadBlastInputs } from '../src/modules/blast/repository.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('blast loader (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function makePr(wsId: string) {
    const db = pg.handle.db;
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId: wsId, owner: 'o', name: `r-${randomUUID()}`, fullName: `o/${randomUUID()}` })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId: wsId,
        repoId: repo!.id,
        number: 1,
        title: 'x',
        author: 'a',
        branch: 'b',
        base: 'main',
        headSha: 'abc',
        status: 'open',
      })
      .returning();
    return { pr: pr!, repo: repo! };
  }

  it('returns repo id and sorted file paths for its own workspace, null for another', async () => {
    const db = pg.handle.db;
    const { pr, repo } = await makePr(workspaceId);
    await db.insert(t.prFiles).values([
      { prId: pr.id, path: 'src/b.ts', additions: 1, deletions: 0 },
      { prId: pr.id, path: 'src/a.ts', additions: 1, deletions: 0 },
    ]);
    const own = await loadBlastInputs(db, workspaceId, pr.id);
    expect(own).toEqual({ repoId: repo.id, changedFiles: ['src/a.ts', 'src/b.ts'] });

    const [other] = await db.insert(t.workspaces).values({ name: 'other' }).returning();
    expect(await loadBlastInputs(db, other!.id, pr.id)).toBeNull();
    expect(await loadBlastInputs(db, workspaceId, randomUUID())).toBeNull();
  });
});
