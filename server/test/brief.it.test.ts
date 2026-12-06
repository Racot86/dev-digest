/**
 * PR Brief cache lifecycle against real Postgres: generate / read / refresh /
 * stale / malformed row / workspace scoping / failed generation.
 * Gated on Docker like the other integration tests. The LLM is a counting fake
 * injected through ContainerOverrides (no module mocks).
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { PrBrief } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import { loadBriefPr } from '../src/modules/brief/repository.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
const config = () => loadConfig({ ...process.env, NODE_ENV: 'test', LOG_LEVEL: 'silent' } as NodeJS.ProcessEnv);

const FIXTURE = {
  summary: 'Adds a rate limiter.',
  risks: [
    {
      kind: 'secret_exposure',
      title: 'Secret in config',
      explanation: 'A literal key is committed.',
      severity: 'high' as const,
      file_refs: ['src/config.ts'],
    },
  ],
  review_focus: [{ file: 'src/config.ts', line: 12, reason: 'secret' }],
};

/** Counts `completeStructured` calls (MockLLMProvider records every call). */
class CountingLLM extends MockLLMProvider {
  failNext = false;
  get structuredCalls() {
    return this.calls.filter((c) => c.method === 'completeStructured');
  }
  override async completeStructured<T>(req: Parameters<MockLLMProvider['completeStructured']>[0]) {
    if (this.failNext) {
      this.calls.push({ method: 'completeStructured', req });
      throw new Error('provider exploded');
    }
    return super.completeStructured(req as never) as never as Promise<never>;
  }
}

d('PR Brief cache lifecycle (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let llm: CountingLLM;
  let workspaceId: string;
  let prId: string;
  let otherPrId: string;

  const db = () => pg.handle.db;
  const rowFor = async (id: string) =>
    (await db().select().from(t.prBrief).where(eq(t.prBrief.prId, id)))[0];

  beforeAll(async () => {
    pg = await startPg();
    await seed(db());
    const [ws] = await db().select().from(t.workspaces);
    workspaceId = ws!.id;
    const [pr] = await db().select().from(t.pullRequests).where(eq(t.pullRequests.number, 482));
    prId = pr!.id;

    // A PR in a different workspace.
    const [other] = await db().insert(t.workspaces).values({ name: 'other' }).returning();
    const [repo] = await db()
      .insert(t.repos)
      .values({ workspaceId: other!.id, owner: 'o', name: 'r', fullName: 'o/r' })
      .returning();
    const [opr] = await db()
      .insert(t.pullRequests)
      .values({
        workspaceId: other!.id,
        repoId: repo!.id,
        number: 1,
        title: 'x',
        author: 'a',
        branch: 'b',
        base: 'main',
        headSha: 'deadbeef',
        status: 'open',
      })
      .returning();
    otherPrId = opr!.id;
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  beforeEach(async () => {
    await app?.close();
    llm = new CountingLLM('openai', { structured: FIXTURE });
    app = await buildApp({
      config: config(),
      db: db(),
      overrides: { llm: { openai: llm, anthropic: llm, openrouter: llm } },
    });
    // Start every test from the seeded state: seeded brief present, seeded head sha.
    const [pr] = await db().select().from(t.pullRequests).where(eq(t.pullRequests.id, prId));
    await db().delete(t.prBrief).where(eq(t.prBrief.prId, prId));
    await db().delete(t.prBrief).where(eq(t.prBrief.prId, otherPrId));
    await db().update(t.pullRequests).set({ headSha: pr!.headSha }).where(eq(t.pullRequests.id, prId));
  });

  const get = (id = prId) => app.inject({ method: 'GET', url: `/pulls/${id}/brief` });
  const gen = (id = prId) => app.inject({ method: 'POST', url: `/pulls/${id}/brief/generate` });

  it('seeded PR #482 brief (T5) parses as PrBrief', async () => {
    const fresh = await buildApp({ config: config(), db: db(), overrides: {} });
    await seed(db()); // idempotent: re-inserts the brief only when absent
    const row = await rowFor(prId);
    expect(PrBrief.safeParse(row!.json).success).toBe(true);
    await fresh.close();
  });

  it('GET with nothing stored returns brief:null and makes zero LLM calls (AC-1, AC-19)', async () => {
    const res = await get();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ brief: null, stale: false });
    expect(llm.structuredCalls).toHaveLength(0);
  });

  it('generate stores the brief with head_sha + generated_at; GET returns it with zero LLM calls (AC-20)', async () => {
    const res = await gen();
    expect(res.statusCode).toBe(200);
    expect(llm.structuredCalls).toHaveLength(1);

    const [pr] = await db().select().from(t.pullRequests).where(eq(t.pullRequests.id, prId));
    const stored = (await rowFor(prId))!.json as { head_sha: string; generated_at: string };
    expect(stored.head_sha).toBe(pr!.headSha);
    expect(typeof stored.generated_at).toBe('string');
    expect(res.json()).toEqual({ brief: stored, stale: false });

    const read = await get();
    expect(read.json()).toEqual({ brief: stored, stale: false });
    expect(llm.structuredCalls).toHaveLength(1); // read added none
  });

  it('a second generate (refresh) replaces the row with a new generated_at (AC-20)', async () => {
    await gen();
    const first = (await rowFor(prId))!.json as { generated_at: string };
    await new Promise((r) => setTimeout(r, 15));
    const res = await gen();
    expect(res.statusCode).toBe(200);
    expect(llm.structuredCalls).toHaveLength(2);

    const rows = await db().select().from(t.prBrief).where(eq(t.prBrief.prId, prId));
    expect(rows).toHaveLength(1);
    const second = rows[0]!.json as { generated_at: string };
    expect(second.generated_at).not.toBe(first.generated_at);
    expect(new Date(second.generated_at).getTime()).toBeGreaterThan(new Date(first.generated_at).getTime());
  });

  it('a head-SHA change makes the stored brief stale (AC-21)', async () => {
    await gen();
    expect((await get()).json().stale).toBe(false);
    await db().update(t.pullRequests).set({ headSha: 'newsha123456' }).where(eq(t.pullRequests.id, prId));
    const res = await get();
    expect(res.json().stale).toBe(true);
    expect(res.json().brief).not.toBeNull();
    expect(llm.structuredCalls).toHaveLength(1);
  });

  it('a malformed stored row reads as brief:null, not an error (AC-23)', async () => {
    await db().insert(t.prBrief).values({ prId, json: { summary: 42, nonsense: true } });
    const res = await get();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ brief: null, stale: false });
    expect(llm.structuredCalls).toHaveLength(0);
  });

  it('a failed generation keeps the previous brief byte-identical (AC-7, AC-24)', async () => {
    await gen();
    const before = JSON.stringify((await rowFor(prId))!.json);

    llm.failNext = true;
    const res = await gen();
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.json().error).toBeDefined();
    expect(llm.structuredCalls).toHaveLength(2); // one call, no re-ask

    expect(JSON.stringify((await rowFor(prId))!.json)).toBe(before);
    // jsonb reorders keys, so compare the data, not the serialized string.
    const read = await get();
    expect(read.json().brief).toEqual(JSON.parse(before));
  });

  it('a failed first generation stores nothing (AC-7)', async () => {
    llm.failNext = true;
    const res = await gen();
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(await rowFor(prId)).toBeUndefined();
  });

  it('a PR from another workspace is 404 on read and generate, with no LLM call and no row (AC-35)', async () => {
    expect((await get(otherPrId)).statusCode).toBe(404);
    expect((await gen(otherPrId)).statusCode).toBe(404);
    expect(llm.calls).toHaveLength(0);
    expect(await rowFor(otherPrId)).toBeUndefined();

    // Repository-level scoping.
    expect(await loadBriefPr(db(), workspaceId, otherPrId)).toBeNull();
    expect(await loadBriefPr(db(), workspaceId, prId)).not.toBeNull();
  });

  it('uses the model from the risk_brief feature setting (AC-26)', async () => {
    const put = await app.inject({
      method: 'PUT',
      url: '/settings',
      payload: { feature_models: { risk_brief: { provider: 'openrouter', model: 'custom/brief-model' } } },
    });
    expect(put.statusCode).toBe(200);

    const res = await gen();
    expect(res.statusCode).toBe(200);
    expect(llm.structuredCalls).toHaveLength(1);
    expect((llm.structuredCalls[0]!.req as { model: string }).model).toBe('custom/brief-model');
    expect((res.json().brief.model as { model: string }).model).toBe('custom/brief-model');
  });
});
