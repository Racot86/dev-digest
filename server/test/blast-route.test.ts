import { describe, it, expect, vi } from 'vitest';
import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { BlastRadius } from '@devdigest/shared';
import { createBlastRoutes, type BlastLoader } from '../src/modules/blast/routes.js';
import type { Container } from '../src/platform/container.js';
import type { BlastResult } from '../src/modules/repo-intel/index.js';
import { MAX_CALLERS_PER_SYMBOL } from '../src/modules/repo-intel/constants.js';

const PR_ID = '11111111-1111-4111-8111-111111111111';
const URL = `/pulls/${PR_ID}/blast`;

const okResult = (line = 12): BlastResult => ({
  changedSymbols: [{ name: 'foo', file: 'src/a.ts', kind: 'function' }],
  callers: [{ file: 'src/x.ts', symbol: 'handler', viaSymbol: 'foo', line, rank: 4 }],
  impactedEndpoints: ['GET /x'],
  factsByFile: { 'src/x.ts': { endpoints: ['GET /x'], crons: [] } },
  degraded: false,
});

async function appWith(opts: {
  loader: BlastLoader;
  result?: BlastResult;
  state?: { status: string; degradedReason?: string };
  flagOn?: boolean;
  logStream?: { write: (s: string) => void };
}) {
  const repoIntel = {
    getBlastRadius: vi.fn(async () => opts.result ?? okResult()),
    getIndexState: vi.fn(async () => opts.state ?? { status: 'full' }),
    getBlastLimits: () => ({ maxCallersPerSymbol: MAX_CALLERS_PER_SYMBOL, bfsDepth: 2 }),
  };
  const app = Fastify(
    opts.logStream ? { logger: { level: 'info', stream: opts.logStream } } : {},
  );
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  // No `llm` member: any model call would throw.
  app.decorate('container', {
    db: {},
    config: { repoIntelEnabled: opts.flagOn ?? true },
    repoIntel,
    auth: {
      currentUser: async () => ({ id: 'u' }),
      currentWorkspace: async () => ({ id: 'ws' }),
    },
  } as unknown as Container);
  await app.register(createBlastRoutes({ loadInputs: opts.loader }));
  return { app, repoIntel };
}

const loaderOk = (): BlastLoader =>
  vi.fn(async () => ({ repoId: 'repo-1', changedFiles: ['src/a.ts'] })) as unknown as BlastLoader;

describe('GET /pulls/:id/blast', () => {
  it('returns a valid BlastRadius, calling the facade once with (repoId, files)', async () => {
    const loader = loaderOk();
    const { app, repoIntel } = await appWith({ loader });
    const res = await app.inject({ method: 'GET', url: URL });
    expect(res.statusCode).toBe(200);
    const body = BlastRadius.parse(res.json());
    expect(body.stats).toEqual({ symbols: 1, callers: 1, endpoints: 1, crons: 0 });
    expect(body.limits?.max_callers_per_symbol).toBe(MAX_CALLERS_PER_SYMBOL);
    expect(body.degraded).toBe(false);
    expect(repoIntel.getBlastRadius).toHaveBeenCalledTimes(1);
    expect(repoIntel.getBlastRadius).toHaveBeenCalledWith('repo-1', ['src/a.ts']);
    expect(loader).toHaveBeenCalledWith(expect.anything(), 'ws', PR_ID);
    await app.close();
  });

  it('404s for an unknown / cross-workspace PR without touching the facade', async () => {
    const { app, repoIntel } = await appWith({ loader: (async () => null) as BlastLoader });
    const res = await app.inject({ method: 'GET', url: URL });
    expect(res.statusCode).toBe(404);
    expect(repoIntel.getBlastRadius).not.toHaveBeenCalled();
    await app.close();
  });

  it('rejects a non-uuid id with 400', async () => {
    const loader = loaderOk();
    const { app } = await appWith({ loader });
    const res = await app.inject({ method: 'GET', url: '/pulls/not-a-uuid/blast' });
    expect(res.statusCode).toBe(400);
    expect(loader).not.toHaveBeenCalled();
    await app.close();
  });

  it('serializes through the response schema (invalid line -> 500, no leak)', async () => {
    const { app } = await appWith({ loader: loaderOk(), result: okResult(1.5) });
    const res = await app.inject({ method: 'GET', url: URL });
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('1.5');
    await app.close();
  });

  it('logs that the ready index was read', async () => {
    const lines: string[] = [];
    const { app } = await appWith({ loader: loaderOk(), logStream: { write: (s) => lines.push(s) } });
    await app.inject({ method: 'GET', url: URL });
    const line = lines.find((l) => l.includes('blast: read repo-intel index'));
    expect(line).toBeDefined();
    expect(line).toContain('"source":"index"');
    expect(line).toContain('"callers":1');
    await app.close();
  });

  it('derives the degraded reason from the index state / flag', async () => {
    const degradedResult: BlastResult = {
      changedSymbols: [],
      callers: [],
      impactedEndpoints: [],
      degraded: true,
      reason: 'no_data',
    };
    const reasonFor = async (o: { state?: { status: string; degradedReason?: string }; flagOn?: boolean }) => {
      const { app } = await appWith({ loader: loaderOk(), result: degradedResult, ...o });
      const body = BlastRadius.parse((await app.inject({ method: 'GET', url: URL })).json());
      await app.close();
      return body.reason;
    };
    expect(await reasonFor({ state: { status: 'failed' } })).toBe('index_failed');
    expect(await reasonFor({ state: { status: 'degraded', degradedReason: 'repo_too_large' } })).toBe(
      'repo_too_large',
    );
    expect(await reasonFor({ state: { status: 'degraded' } })).toBe('no_data');
    expect(await reasonFor({ flagOn: false })).toBe('flag_off');
  });

  it('reports a partial index as degraded with index_partial', async () => {
    const { app } = await appWith({ loader: loaderOk(), state: { status: 'partial' } });
    const body = BlastRadius.parse((await app.inject({ method: 'GET', url: URL })).json());
    expect(body.degraded).toBe(true);
    expect(body.reason).toBe('index_partial');
    await app.close();
  });
});
