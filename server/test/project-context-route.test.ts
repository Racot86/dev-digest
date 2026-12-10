/**
 * Route tests for POST /repos/:id/project-context/reindex (and GET list shape).
 * Fake container + fake drizzle select chain; real temp clone dir; fixed clock.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Fastify from 'fastify';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { AppError } from '../src/platform/errors.js';
import type { Container } from '../src/platform/container.js';
import projectContextRoutes from '../src/modules/project-context/routes.js';

const REPO_ID = '11111111-1111-4111-8111-111111111111';
let clone: string;

async function build() {
  const chain = (rows: unknown[]) => {
    const c: Record<string, unknown> = { where: () => c };
    c.then = (res: (v: unknown[]) => unknown, rej: (e: unknown) => unknown) =>
      Promise.resolve(rows).then(res, rej);
    return c;
  };
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof AppError) return reply.status(err.statusCode).send({ error: { code: err.code } });
    return reply.status((err as { statusCode?: number }).statusCode ?? 500).send({ error: { code: 'x' } });
  });
  app.decorate('container', {
    db: {
      select: () => ({
        from: () => chain([{ id: REPO_ID, owner: 'o', name: 'n', clonePath: clone }]),
      }),
    },
    config: {},
    tokenizer: { count: () => 0 },
    agentsRepo: { list: async () => [] },
    auth: { currentUser: async () => ({ id: 'u' }), currentWorkspace: async () => ({ id: 'ws' }) },
  } as unknown as Container);
  await app.register(projectContextRoutes);
  return app;
}

describe('POST /repos/:id/project-context/reindex', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    clone = await fs.mkdtemp(path.join(os.tmpdir(), 'pc-route-'));
    await fs.mkdir(path.join(clone, 'docs'));
    await fs.writeFile(path.join(clone, 'docs', 'a.md'), 'aaaa');
  });
  afterEach(async () => {
    vi.useRealTimers();
    await fs.rm(clone, { recursive: true, force: true });
  });

  it('rescans the clone and returns { documents, summary } with a fresh refreshed_at', async () => {
    const app = await build();
    const first = await app.inject({ method: 'GET', url: `/repos/${REPO_ID}/project-context` });

    // a doc added after the first (cached) listing
    await fs.writeFile(path.join(clone, 'docs', 'b.md'), 'bbbb');
    vi.setSystemTime(new Date('2026-01-01T00:10:00.000Z'));
    const cached = await app.inject({ method: 'GET', url: `/repos/${REPO_ID}/project-context` });
    const fresh = await app.inject({ method: 'POST', url: `/repos/${REPO_ID}/project-context/reindex` });

    // GET is cached: the new doc is not visible yet
    expect(first.json().documents).toHaveLength(1);
    expect(cached.json().documents).toHaveLength(1);
    // reindex sees it, same shape, new timestamp
    expect(fresh.statusCode).toBe(200);
    expect(fresh.json().documents.map((d: { path: string }) => d.path)).toEqual(['docs/a.md', 'docs/b.md']);
    expect(fresh.json().documents[0].kind).toBe('doc');
    expect(fresh.json().summary.refreshed_at).toBe('2026-01-01T00:10:00.000Z');
  });

  it('rejects a non-uuid repo id with 400 and no longer exposes PUT document', async () => {
    const app = await build();
    const bad = await app.inject({ method: 'POST', url: '/repos/nope/project-context/reindex' });
    const put = await app.inject({
      method: 'PUT',
      url: `/repos/${REPO_ID}/project-context/document`,
      payload: { path: 'docs/a.md', text: 'x' },
    });

    // params schema validates the id
    expect(bad.statusCode).toBe(400);
    // the save route was removed
    expect(put.statusCode).toBe(404);
  });
});
