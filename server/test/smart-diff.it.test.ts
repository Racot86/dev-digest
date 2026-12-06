/**
 * GET /pulls/:id/smart-diff against real Postgres: latest-review-per-agent rule,
 * boilerplate grouping and workspace scoping. Gated on Docker like the other
 * integration tests.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import type { SmartDiff } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

d('smart-diff route (Testcontainers pg)', () => {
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

  async function addReview(prId: string, agentId: string, createdAt: Date, line: number, file: string) {
    const db = pg.handle.db;
    const [rv] = await db
      .insert(t.reviews)
      .values({ workspaceId, prId, agentId, kind: 'review', createdAt })
      .returning();
    await db.insert(t.findings).values({
      reviewId: rv!.id,
      file,
      startLine: line,
      endLine: line,
      severity: 'WARNING',
      category: 'bug',
      title: 't',
      rationale: 'r',
      confidence: 0.9,
    });
  }

  it('uses the latest review of each agent and groups lock files as boilerplate', async () => {
    const db = pg.handle.db;
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'sd', fullName: 'acme/sd' })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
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
    await db.insert(t.prFiles).values([
      { prId: pr!.id, path: 'src/a.ts', additions: 3, deletions: 1 },
      { prId: pr!.id, path: 'pnpm-lock.yaml', additions: 10, deletions: 0 },
    ]);
    const agentA = randomUUID();
    const agentB = randomUUID();
    await addReview(pr!.id, agentA, new Date('2026-01-01'), 5, 'src/a.ts'); // superseded
    await addReview(pr!.id, agentA, new Date('2026-01-02'), 9, 'src/a.ts');
    await addReview(pr!.id, agentB, new Date('2026-01-01'), 3, 'src/a.ts');

    const app = await buildApp({ config: config(), db });
    const res = await app.inject({ method: 'GET', url: `/pulls/${pr!.id}/smart-diff` });
    expect(res.statusCode).toBe(200);
    const body = res.json() as SmartDiff;
    expect(body.groups.map((g) => g.role)).toEqual(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
    expect(body.groups[0]!.files[0]!.finding_lines).toEqual([3, 9]);
    expect(body.groups[4]!.files.map((f) => f.path)).toEqual(['pnpm-lock.yaml']);
  });

  it('404s for a random id and for a PR that lives in another workspace', async () => {
    const db = pg.handle.db;
    const app = await buildApp({ config: config(), db });
    const missing = await app.inject({ method: 'GET', url: `/pulls/${randomUUID()}/smart-diff` });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe('not_found');

    const [other] = await db.insert(t.workspaces).values({ name: 'other' }).returning();
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId: other!.id, owner: 'evil', name: 'x', fullName: 'evil/x' })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId: other!.id,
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
    const res = await app.inject({ method: 'GET', url: `/pulls/${pr!.id}/smart-diff` });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
  });
});
