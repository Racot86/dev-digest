// Covers: dry-run "try" of one eval case. Same in-memory repo + scripted provider as eval-routes.
//   - a saved case returns passed/failed from scoring
//   - a try never creates a run nor records results
//   - a draft try validates the manual diff / expectation (422)
//   - a missing provider key is a 422 missing_api_key
import { describe, it, expect, afterEach } from 'vitest';
import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler, hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';
import { AppError, NotFoundError } from '../src/platform/errors.js';
import { createEvalRoutes } from '../src/modules/eval/routes.js';
import { ActiveRunExistsError, DuplicateCaseError, type EvalRepository } from '../src/modules/eval/repository.js';
import { EvalStore, ScriptedLLM, SIMPLE_DIFF, WS_A, buildFakeEvalRepository, fakeContainer, finding } from './helpers/eval-fakes.js';

const FakeRepo = buildFakeEvalRepository({ DuplicateCaseError, ActiveRunExistsError, NotFoundError });

const apps: { close(): Promise<unknown> }[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((a) => a.close()));
});

async function build(o: { llm?: ScriptedLLM; noKey?: boolean } = {}) {
  const store = new EvalStore();
  const llm = o.llm ?? new ScriptedLLM();
  const app = Fastify({ logger: false });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((err, _req, reply) => {
    if (hasZodFastifySchemaValidationErrors(err)) {
      return reply.status(422).send({ error: { code: 'validation_error', message: 'bad', details: err.validation } });
    }
    if (err instanceof AppError) {
      return reply.status(err.statusCode).send({ error: { code: err.code, message: err.message, details: err.details } });
    }
    return reply.status(500).send({ error: { code: 'internal_error', message: String(err) } });
  });
  app.decorate('container', fakeContainer(store, llm, { noKey: o.noKey ?? false }));
  const repo = new FakeRepo(store);
  // Any persistence during a try is a bug: make the write methods explode.
  const boom = async () => {
    throw new Error('a try must not write');
  };
  Object.assign(repo, { createRunWithSnapshot: boom, recordCaseResult: boom, finishRun: boom, markRunning: boom, insertCase: boom });
  await app.register(createEvalRoutes({ repo: repo as unknown as EvalRepository }));
  apps.push(app);
  return { app, store, llm };
}

const manualBody = (over: Record<string, unknown> = {}) => ({
  source: 'manual',
  name: 'draft',
  expectation_kind: 'must_find',
  file: 'a.ts',
  start_line: 2,
  end_line: 2,
  input: { diff: SIMPLE_DIFF, files: [{ path: 'a.ts', status: 'modified', additions: 1, deletions: 0 }], meta: { title: 't' } },
  ...over,
});

describe('eval case try (dry run)', () => {
  it('a saved case passes or fails by scoring and persists nothing', async () => {
    const hit = new ScriptedLLM({ respond: () => ({ findings: [finding('f', 'a.ts', 2, 2)] }) });
    const { app, store } = await build({ llm: hit });
    const agent = store.addAgent(WS_A);
    const c = store.addCase(WS_A, agent.id);

    const ok = await app.inject({ method: 'POST', url: `/eval-cases/${c.id}/try` });
    // the try succeeds
    expect(ok.statusCode).toBe(200);
    // the scripted finding lands on the expected range, so the case passes
    expect(ok.json()).toMatchObject({ passed: true, errored: false, matched: true, expectation_kind: 'must_find', model: 'scripted/model-1' });
    // no run and no result rows were created
    expect(store.runs.size).toBe(0);
    expect(store.results.size).toBe(0);

    const miss = await build();
    const a2 = miss.store.addAgent(WS_A);
    const c2 = miss.store.addCase(WS_A, a2.id);
    const failed = await miss.app.inject({ method: 'POST', url: `/eval-cases/${c2.id}/try` });
    // no findings for a must_find case is a fail, not an error
    expect(failed.json()).toMatchObject({ passed: false, errored: false, matched: false });
  });

  it('a draft try validates the manual body and runs without saving', async () => {
    const { app, store } = await build({ llm: new ScriptedLLM({ respond: () => ({ findings: [finding('f', 'a.ts', 2, 2)] }) }) });
    const agent = store.addAgent(WS_A);
    const url = `/agents/${agent.id}/eval-cases/try`;

    const bad = await app.inject({ method: 'POST', url, payload: manualBody({ file: 'nope.ts' }) });
    // a file that is not in the diff is a 422 naming the field
    expect(bad.statusCode).toBe(422);
    expect(bad.json().error.details.field).toBe('file');

    const ok = await app.inject({ method: 'POST', url, payload: manualBody() });
    // a valid draft runs and scores
    expect(ok.statusCode).toBe(200);
    expect(ok.json().passed).toBe(true);
    // nothing was stored
    expect(store.cases.size).toBe(0);
    expect(store.runs.size).toBe(0);
  });

  it('a missing provider key is a 422 missing_api_key', async () => {
    const { app, store } = await build({ noKey: true });
    const agent = store.addAgent(WS_A);
    const c = store.addCase(WS_A, agent.id);
    const res = await app.inject({ method: 'POST', url: `/eval-cases/${c.id}/try` });
    // the credential is checked before any model call
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('missing_api_key');
  });
});
