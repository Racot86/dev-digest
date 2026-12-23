/**
 * Agent performance against real Postgres: joins, window bounds and workspace
 * scoping of the repository. Gated on Docker like the other integration tests.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import * as t from '../src/db/schema.js';
import { PerformanceRepository } from '../src/modules/agent-performance/repository.js';
import { PerformanceService } from '../src/modules/agent-performance/service.js';

const d = (await dockerAvailable()) ? describe : describe.skip;

d('agent performance (Testcontainers pg)', () => {
  let pg: PgFixture;

  beforeAll(async () => {
    pg = await startPg();
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('aggregates the runs and decisions of one workspace inside the period', async () => {
    const db = pg.handle.db;
    const [mine, other] = await db.insert(t.workspaces).values([{ name: 'mine' }, { name: 'other' }]).returning();
    const [agent] = await db
      .insert(t.agents)
      .values({ workspaceId: mine!.id, name: 'A', provider: 'openai', model: 'm', systemPrompt: 'p' })
      .returning();
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId: mine!.id, owner: 'o', name: 'n', fullName: 'o/n' })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId: mine!.id,
        repoId: repo!.id,
        number: 1,
        title: 'x',
        author: 'a',
        branch: 'b',
        base: 'main',
        headSha: 'sha',
        status: 'open',
      })
      .returning();
    const base = { agentId: agent!.id, provider: 'openai', model: 'm', status: 'done' };
    const [inside] = await db
      .insert(t.agentRuns)
      .values([
        { ...base, workspaceId: mine!.id, ranAt: new Date('2026-06-10T00:00:00Z'), costUsd: 0.5 },
        { ...base, workspaceId: mine!.id, ranAt: new Date('2026-06-11T00:00:00Z'), costUsd: 9 },
        { ...base, workspaceId: other!.id, ranAt: new Date('2026-06-10T01:00:00Z'), costUsd: 7 },
      ])
      .returning();
    const [review] = await db
      .insert(t.reviews)
      .values({ workspaceId: mine!.id, prId: pr!.id, agentId: agent!.id, runId: inside!.id, kind: 'review' })
      .returning();
    const finding = {
      reviewId: review!.id,
      file: 'f',
      startLine: 1,
      endLine: 1,
      severity: 'CRITICAL',
      category: 'bug',
      title: 't',
      rationale: 'r',
      confidence: 1,
    };
    await db.insert(t.findings).values([{ ...finding, acceptedAt: new Date() }, finding]);

    const service = new PerformanceService(new PerformanceRepository(db));
    const query = { period: 'custom' as const, from: '2026-06-10', to: '2026-06-10' };
    const report = await service.report(mine!.id, query);

    expect(report.summary).toMatchObject({ runs: 1, total_cost_usd: 0.5, accepted: 1, pending: 1, decided: 1 });
    const stats = await service.agentStats(mine!.id, agent!.id, query);
    expect(stats.findings_by_severity.CRITICAL).toBe(2);
    await expect(service.agentStats(other!.id, agent!.id, query)).rejects.toThrow('Agent not found');
  });
});
