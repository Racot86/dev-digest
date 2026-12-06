import { describe, it, expect, vi, afterEach } from 'vitest';
import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import * as t from '../src/db/schema.js';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import { AppError } from '../src/platform/errors.js';
import type { Container } from '../src/platform/container.js';
import { createBriefRoutes } from '../src/modules/brief/routes.js';
import { GENERATE_RATE_LIMIT } from '../src/modules/brief/constants.js';
import type { BriefFacts, BriefFactsInput } from '../src/modules/brief/types.js';

const PR_ID = '11111111-1111-4111-8111-111111111111';
const GET = `/pulls/${PR_ID}/brief`;
const POST = `${GET}/generate`;
const HEAD = 'sha-head-1';

const prRow = { id: PR_ID, repoId: 'repo-1', title: 'Add retry', body: null, headSha: HEAD, owner: 'acme', name: 'app' };
const fileRows = [
  { path: 'src/real.ts', additions: 5, deletions: 1, patch: '@@ -1,2 +1,3 @@\n+const x = 1;' },
  { path: 'src/other.ts', additions: 2, deletions: 2, patch: null },
];

interface DbState {
  pr: typeof prRow | null;
  stored: unknown;
  inserts: unknown[];
}

/** Table-keyed fake of the drizzle chains the brief repository uses. */
function fakeDb(state: DbState) {
  const chain = (result: unknown[]) => {
    const c: Record<string, unknown> = {};
    for (const m of ['innerJoin', 'where', 'orderBy']) c[m] = () => c;
    c.then = (res: (v: unknown[]) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej);
    return c;
  };
  return {
    select: (sel: Record<string, unknown>) => ({
      from: (table: unknown) => {
        if (table === t.pullRequests) {
          if (!state.pr) return chain([]);
          return chain([sel && 'title' in sel ? state.pr : { id: state.pr.id }]);
        }
        if (table === t.prFiles) return chain(fileRows);
        if (table === t.prBrief) return chain(state.stored === undefined ? [] : [{ json: state.stored }]);
        return chain([]);
      },
    }),
    insert: () => ({
      values: (v: { json: unknown }) => ({
        onConflictDoUpdate: async () => {
          state.inserts.push(v.json);
          state.stored = v.json;
        },
      }),
    }),
  };
}

const factsInput = (o: Partial<BriefFactsInput> = {}): BriefFactsInput => ({
  title: prRow.title,
  body: null,
  intent: null,
  files: [],
  blast: null,
  linkedIssue: null,
  specs: [],
  missing: [{ source: 'intent', reason: 'not_stored' }],
  ...o,
});

const goodOutput = {
  summary: 'Adds retry to the client.',
  risks: [
    { kind: 'logic', title: 'Retry loop', explanation: 'May spin.', severity: 'high', file_refs: ['./src/real.ts', 'src/invented.ts'] },
    { kind: 'logic', title: 'Ghost', explanation: 'Invented only.', severity: 'low', file_refs: ['src/invented.ts'] },
  ],
  review_focus: [
    { file: 'src/real.ts', line: 3, reason: 'Loop bound' },
    { file: 'src/invented.ts', line: 1, reason: 'nope' },
  ],
};

async function build(
  o: {
    pr?: typeof prRow | null;
    stored?: unknown;
    structured?: unknown;
    llm?: MockLLMProvider;
    resolveModel?: ReturnType<typeof vi.fn>;
    rateLimit?: boolean;
    factsInput?: BriefFactsInput;
  } = {},
) {
  const state: DbState = { pr: o.pr === undefined ? prRow : o.pr, stored: o.stored, inserts: [] };
  const lines: Record<string, unknown>[] = [];
  const llm = o.llm ?? new MockLLMProvider('openai', { structured: o.structured ?? goodOutput });
  const llmFactory = vi.fn(async () => llm);
  const resolveModel = o.resolveModel ?? vi.fn(async () => ({ provider: 'openai', model: 'brief-model-x' }));
  const facts: BriefFacts = { collect: vi.fn(async () => o.factsInput ?? factsInput()) };

  const app = Fastify({
    logger: { level: 'info', stream: { write: (s: string) => lines.push(JSON.parse(s)) } },
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.statusCode).send({ error: { code: err.code, message: err.message } });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 429) return reply.status(429).send({ error: { code: 'rate_limited', message: 'Too many requests' } });
    return reply.status(500).send({ error: { code: 'internal_error', message: 'Internal error' } });
  });
  app.decorate('container', {
    db: fakeDb(state),
    llm: llmFactory,
    auth: {
      currentUser: async () => ({ id: 'u' }),
      currentWorkspace: async () => ({ id: 'ws' }),
    },
  } as unknown as Container);
  // The app only registers the limiter outside NODE_ENV=test; register it here when asked.
  if (o.rateLimit) await app.register(rateLimit, { global: false });
  await app.register(
    createBriefRoutes({
      facts,
      resolveModel: resolveModel as never,
      now: () => new Date('2026-12-06T10:00:00.000Z'),
    }),
  );
  return { app, state, lines, llm, llmFactory, resolveModel, facts };
}

const storedBrief = (head = HEAD) => ({
  summary: 'Stored summary',
  review_focus: [],
  risks: { risks: [] },
  intent: null,
  blast: null,
  history: { history: [] },
  head_sha: head,
  generated_at: '2026-12-01T00:00:00.000Z',
  model: { provider: 'openai', model: 'm' },
  missing_context: [],
  dropped: { risks: 0, review_focus: 0 },
});

const structuredCalls = (llm: MockLLMProvider) => llm.calls.filter((c) => c.method === 'completeStructured');

afterEach(() => vi.useRealTimers());

describe('GET /pulls/:id/brief', () => {
  it('AC-1/AC-19: nothing stored -> brief null, zero model calls, no resolver or facts work', async () => {
    const { app, llm, llmFactory, resolveModel, facts } = await build();
    const res = await app.inject({ method: 'GET', url: GET });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ brief: null, stale: false });
    expect(llm.calls).toHaveLength(0);
    expect(llmFactory).not.toHaveBeenCalled();
    expect(resolveModel).not.toHaveBeenCalled();
    expect(facts.collect).not.toHaveBeenCalled();
    await app.close();
  });

  it('AC-19/AC-21: returns the stored brief; stale flips true after a head SHA change, with no model call', async () => {
    const fresh = await build({ stored: storedBrief() });
    expect((await fresh.app.inject({ method: 'GET', url: GET })).json()).toMatchObject({
      brief: { summary: 'Stored summary' },
      stale: false,
    });
    await fresh.app.close();

    const stale = await build({ stored: storedBrief('older-sha') });
    const res = await stale.app.inject({ method: 'GET', url: GET });
    expect(res.json().stale).toBe(true);
    expect(res.json().brief.head_sha).toBe('older-sha');
    expect(stale.llm.calls).toHaveLength(0);
    await stale.app.close();
  });

  it('AC-23: malformed stored JSON reads as brief null (200), not an error', async () => {
    const { app, llm } = await build({ stored: { summary: 42, junk: true } });
    const res = await app.inject({ method: 'GET', url: GET });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ brief: null, stale: false });
    expect(llm.calls).toHaveLength(0);
    await app.close();
  });

  it('AC-35: unknown PR -> 404; non-uuid id is rejected before the service runs', async () => {
    const { app, facts } = await build({ pr: null });
    expect((await app.inject({ method: 'GET', url: GET })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/pulls/nope/brief' })).statusCode).not.toBe(200);
    expect(facts.collect).not.toHaveBeenCalled();
    await app.close();
  });
});

describe('POST /pulls/:id/brief/generate', () => {
  it('AC-2/AC-24/AC-26: one completeStructured call, maxRetries 0, model from the risk_brief resolver, grounded result stored', async () => {
    const { app, llm, state, resolveModel } = await build();
    const res = await app.inject({ method: 'POST', url: POST });
    expect(res.statusCode).toBe(200);

    const calls = structuredCalls(llm);
    expect(calls).toHaveLength(1);
    expect(llm.calls).toHaveLength(1);
    const req = calls[0]!.req as { model: string; maxRetries: number; schemaName: string; messages: { content: string }[] };
    expect(req.maxRetries).toBe(0);
    expect(req.model).toBe('brief-model-x');
    expect(resolveModel).toHaveBeenCalledTimes(1);
    expect(resolveModel).toHaveBeenCalledWith('ws', 'risk_brief');
    // the prompt carries file names, never hunk text
    const prompt = req.messages.map((m) => m.content).join('\n');
    expect(prompt).toContain('Title: Add retry');
    expect(prompt).not.toContain('const x = 1');

    const body = res.json();
    expect(body.stale).toBe(false);
    expect(body.brief.head_sha).toBe(HEAD);
    expect(body.brief.generated_at).toBe('2026-12-06T10:00:00.000Z');
    expect(body.brief.model).toEqual({ provider: 'openai', model: 'brief-model-x' });
    expect(body.brief.missing_context).toContainEqual({ source: 'intent', reason: 'not_stored' });
    // invented paths dropped, valid one normalised
    expect(body.brief.risks.risks).toHaveLength(1);
    expect(body.brief.risks.risks[0].file_refs).toEqual(['src/real.ts']);
    expect(body.brief.review_focus).toEqual([{ file: 'src/real.ts', line: 3, reason: 'Loop bound' }]);
    expect(body.brief.dropped).toEqual({ risks: 1, review_focus: 1 });
    expect(state.inserts).toHaveLength(1);
    await app.close();
  });

  it('AC-25: logs exactly one `brief: model call` entry carrying all fields', async () => {
    const { app, lines } = await build();
    await app.inject({ method: 'POST', url: POST });
    const entries = lines.filter((l) => l.msg === 'brief: model call');
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      feature: 'risk_brief',
      provider: 'openai',
      model: 'brief-model-x',
      prId: PR_ID,
      tokensIn: 100,
      tokensOut: 50,
      costUsd: 0.001,
      attempts: 1,
    });
    for (const k of ['estInputTokens', 'trimmed', 'durationMs']) expect(entries[0]).toHaveProperty(k);
    expect(JSON.stringify(entries[0])).not.toContain('Adds retry to the client');
    await app.close();
  });

  it('AC-17: logs one `brief: grounding` entry with the invented path and dropped counts', async () => {
    const { app, lines } = await build();
    await app.inject({ method: 'POST', url: POST });
    const entries = lines.filter((l) => l.msg === 'brief: grounding');
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      prId: PR_ID,
      droppedPaths: ['src/invented.ts'],
      dropped: { risks: 1, review_focus: 1 },
    });
    await app.close();
  });

  it('AC-30: an over-budget input is stored with missing_context over_budget/truncated', async () => {
    const { app, state } = await build({ factsInput: factsInput({ body: 'x'.repeat(200_000) }) });
    const res = await app.inject({ method: 'POST', url: POST });
    expect(res.statusCode).toBe(200);
    expect(res.json().brief.missing_context).toContainEqual({ source: 'over_budget', reason: 'truncated' });
    expect(state.inserts[0]).toMatchObject({
      missing_context: expect.arrayContaining([{ source: 'over_budget', reason: 'truncated' }]),
    });
    await app.close();
  });

  it('two concurrent generates for one PR share a single model call', async () => {
    const llm = new MockLLMProvider('openai', { structured: goodOutput });
    const { app, state } = await build({ llm });
    const [a, b] = await Promise.all([
      app.inject({ method: 'POST', url: POST }),
      app.inject({ method: 'POST', url: POST }),
    ]);
    expect(a.statusCode).toBe(200);
    expect(b.statusCode).toBe(200);
    expect(structuredCalls(llm)).toHaveLength(1);
    expect(state.inserts).toHaveLength(1);
    // guard is cleared afterwards: a later generate calls the model again
    await app.inject({ method: 'POST', url: POST });
    expect(structuredCalls(llm)).toHaveLength(2);
    await app.close();
  });

  it('AC-34: model output without `summary` is rejected, nothing stored', async () => {
    const { summary: _s, ...noSummary } = goodOutput;
    const { app, state, llm } = await build({ structured: noSummary });
    const res = await app.inject({ method: 'POST', url: POST });
    expect(res.statusCode).toBeGreaterThanOrEqual(500);
    expect(llm.calls).toHaveLength(1);
    expect(state.inserts).toHaveLength(0);
    // no model text leaks into the error body
    expect(res.body).not.toContain('Retry loop');
    await app.close();
  });

  it('AC-7: adapter failure -> error status, previous brief untouched, no write, no model text in the body', async () => {
    const llm = new MockLLMProvider('openai');
    llm.completeStructured = vi.fn(async () => {
      throw new Error('upstream said SECRET_RAW_MODEL_TEXT');
    }) as never;
    const { app, state } = await build({ llm, stored: storedBrief() });
    const res = await app.inject({ method: 'POST', url: POST });
    expect(res.statusCode).toBe(502);
    expect(res.body).not.toContain('SECRET_RAW_MODEL_TEXT');
    expect(state.inserts).toHaveLength(0);
    expect(state.stored).toEqual(storedBrief());
    await app.close();
  });

  it('AC-35: unknown PR -> 404 with no model call and no write', async () => {
    const { app, llm, state, facts, resolveModel } = await build({ pr: null });
    const res = await app.inject({ method: 'POST', url: POST });
    expect(res.statusCode).toBe(404);
    expect(llm.calls).toHaveLength(0);
    expect(facts.collect).not.toHaveBeenCalled();
    expect(resolveModel).not.toHaveBeenCalled();
    expect(state.inserts).toHaveLength(0);
    await app.close();
  });

  it('AC-36: a hung model call times out with 504 and writes nothing', async () => {
    vi.useFakeTimers();
    const llm = new MockLLMProvider('openai');
    llm.completeStructured = vi.fn(() => new Promise(() => undefined)) as never;
    const { app, state } = await build({ llm });
    const pending = app.inject({ method: 'POST', url: POST });
    await vi.advanceTimersByTimeAsync(60_001);
    const res = await pending;
    expect(res.statusCode).toBe(504);
    expect(res.json().error.code).toBe('brief_timeout');
    expect(state.inserts).toHaveLength(0);
    await app.close();
  });

  it('AC-36: with the rate limiter registered, the 11th generate in a minute is 429; GET is unaffected', async () => {
    const { app } = await build({ rateLimit: true });
    const statuses: number[] = [];
    for (let i = 0; i < GENERATE_RATE_LIMIT.max + 1; i++) {
      statuses.push((await app.inject({ method: 'POST', url: POST })).statusCode);
    }
    expect(statuses.slice(0, GENERATE_RATE_LIMIT.max).every((s) => s === 200)).toBe(true);
    expect(statuses[GENERATE_RATE_LIMIT.max]).toBe(429);
    expect((await app.inject({ method: 'GET', url: GET })).statusCode).toBe(200);
    await app.close();
  });
});
