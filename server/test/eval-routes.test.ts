// Covers: the eval HTTP surface (Fastify inject) over the real routes, service and executor, with an
// in-memory repository (the DB boundary) and a scripted provider. No model, no Postgres, no network.
//   - AC-8/9/10/11/15: preview writes nothing; accepted -> must_find/active, dismissed -> must_not_flag/draft;
//     create defaults to draft and only PATCH activates; duplicate source -> 409 with the existing id
//   - AC-13a (named): a forged `input` on a finding create is ignored; PATCH with `input` -> 422;
//     a decision flipped after preview -> 422 decision_changed
//   - AC-18 (named): an off-hunk PATCH -> 422 naming start_line; a valid PATCH bumps updated_at
//   - AC-22/29/30/38/39/42/43/65: run lifecycle, failure modes, payload projection, snapshot key set
//   - AC-48/63: compare across agents -> 422; every route 404s for a second workspace's ids
//   - AC-64: param/body validation and mass-assignment stripping
//   - AC-66/67: limiter (6th start -> 429), one active run per agent (409), 100-case cap
//   - AC-68: boot sweep marks interrupted runs failed and keeps their results
import { describe, it, expect, vi, afterEach } from 'vitest';
import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import {
  hasZodFastifySchemaValidationErrors,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import { AppError, NotFoundError } from '../src/platform/errors.js';
import { createEvalRoutes } from '../src/modules/eval/routes.js';
import { ActiveRunExistsError, DuplicateCaseError, type EvalRepository } from '../src/modules/eval/repository.js';
import { EvalStore, ScriptedLLM, SIMPLE_DIFF, WS_A, WS_B, buildFakeEvalRepository, fakeContainer, finding } from './helpers/eval-fakes.js';

// The repository is the DB boundary: inject the in-memory twin through the service seam.
const FakeRepo = buildFakeEvalRepository({ DuplicateCaseError, ActiveRunExistsError, NotFoundError });

const apps: { close(): Promise<unknown> }[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((a) => a.close()));
});

async function build(o: { rateLimit?: boolean; llm?: ScriptedLLM; noKey?: boolean; sweepThrows?: boolean; prepare?: (s: EvalStore) => void } = {}) {
  const store = new EvalStore();
  const llm = o.llm ?? new ScriptedLLM();
  o.prepare?.(store);
  const app = Fastify({ logger: false });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((err, _req, reply) => {
    if (hasZodFastifySchemaValidationErrors(err)) {
      return reply.status(422).send({ error: { code: 'validation_error', message: 'Request validation failed', details: err.validation } });
    }
    if (err instanceof AppError) {
      return reply.status(err.statusCode).send({ error: { code: err.code, message: err.message, details: err.details } });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 429) return reply.status(429).send({ error: { code: 'rate_limited', message: 'Too many requests' } });
    return reply.status(500).send({ error: { code: 'internal_error', message: String(err) } });
  });
  app.decorate('container', fakeContainer(store, llm, { noKey: o.noKey ?? false }));
  // The app only registers the limiter outside NODE_ENV=test; register it here when asked (AC-66).
  if (o.rateLimit) await app.register(rateLimit, { global: false });
  const repo = new FakeRepo(store);
  // Simulates an unreachable database at boot (no Postgres in the hermetic CI job).
  if (o.sweepThrows) repo.failInterrupted = async () => { throw new Error('connect ECONNREFUSED'); };
  await app.register(createEvalRoutes({ repo: repo as unknown as EvalRepository }));
  apps.push(app);
  return { app, store, llm };
}

const doneRun = (store: EvalStore, id: string) => vi.waitFor(() => expect(store.runs.get(id)!.status).toBe('done'), { timeout: 5000, interval: 5 });
const settled = (store: EvalStore, id: string) =>
  vi.waitFor(() => expect(['done', 'failed']).toContain(store.runs.get(id)!.status), { timeout: 5000, interval: 5 });

const manualBody = (over: Record<string, unknown> = {}) => ({
  source: 'manual',
  name: 'manual case',
  expectation_kind: 'must_find',
  file: 'a.ts',
  start_line: 2,
  end_line: 2,
  input: { diff: SIMPLE_DIFF, files: [{ path: 'a.ts', status: 'modified', additions: 1, deletions: 0 }], meta: { title: 't' } },
  ...over,
});

const findingBody = (findingId: string, over: Record<string, unknown> = {}) => ({
  source: 'finding',
  source_finding_id: findingId,
  name: 'from finding',
  expectation_kind: 'must_find',
  file: 'a.ts',
  start_line: 2,
  end_line: 2,
  ...over,
});

describe('eval cases API', () => {
  it('AC-8..AC-15: preview writes nothing, create is server-derived and draft by default, duplicates 409', async () => {
    const { app, store } = await build();
    const agent = store.addAgent(WS_A);
    const accepted = store.addFinding(WS_A, agent.id).finding.id;
    const dismissed = store.addFinding(WS_A, agent.id, { decision: 'dismissed' }).finding.id;

    const p1 = await app.inject({ method: 'GET', url: `/findings/${accepted}/eval-case-preview` });
    // the preview of an accepted finding is a 200
    expect(p1.statusCode).toBe(200);
    // an accepted finding proposes an active must_find
    expect(p1.json()).toMatchObject({ expectation_kind: 'must_find', status: 'active', source_finding_id: accepted });
    const p2 = await app.inject({ method: 'GET', url: `/findings/${dismissed}/eval-case-preview` });
    // a dismissed finding proposes a draft must_not_flag that needs confirmation
    expect(p2.json()).toMatchObject({ expectation_kind: 'must_not_flag', status: 'draft' });
    // AC-8: previews persist nothing
    expect(store.cases.size).toBe(0);

    // AC-13a: the client sends a forged input and no status
    const forged = { diff: 'FORGED DIFF', files: [], meta: {} };
    const created = await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-cases`, payload: findingBody(accepted, { input: forged }) });
    // the case is created
    expect(created.statusCode).toBe(201);
    // AC-11: without a status the case is a draft
    expect(created.json().status).toBe('draft');
    // AC-13a: the stored input is the server-derived diff, not the forged one
    expect(created.json().input.diff).toContain('diff --git a/a.ts b/a.ts');
    expect(created.json().input.diff).not.toContain('FORGED');
    // provenance is server-derived too
    expect(created.json()).toMatchObject({ source_kind: 'finding', source_finding_id: accepted, source_head_sha: 'h2' });
    const caseId = created.json().id as string;

    // AC-15: a second create for the same finding is a 409 carrying the existing case id
    const dup = await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-cases`, payload: findingBody(accepted) });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.details.existing_case_id).toBe(caseId);
    // AC-15: a lost race (pre-check misses, unique index fires) maps to the same 409
    store.racing = true;
    const raced = await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-cases`, payload: findingBody(accepted) });
    store.racing = false;
    expect(raced.statusCode).toBe(409);
    expect(raced.json().error.details.existing_case_id).toBe(caseId);

    // AC-13a: input is immutable after save, so PATCH with `input` is a validation error
    const withInput = await app.inject({ method: 'PATCH', url: `/eval-cases/${caseId}`, payload: { input: forged } });
    expect(withInput.statusCode).toBe(422);
    // AC-11: only an explicit PATCH activates the draft
    const activated = await app.inject({ method: 'PATCH', url: `/eval-cases/${caseId}`, payload: { status: 'active' } });
    expect(activated.json().status).toBe('active');

    // AC-13a (named): the decision flipped after the preview is refused at save time
    const other = store.addFinding(WS_A, agent.id).finding.id;
    store.sources.get(other)!.source.decision = 'dismissed';
    const flipped = await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-cases`, payload: findingBody(other) });
    expect(flipped.statusCode).toBe(422);
    expect(flipped.json().error.details.reason).toBe('decision_changed');
  });

  it('AC-18 (named): an off-hunk PATCH is a 422 naming start_line; a valid PATCH strictly increases updated_at', async () => {
    const { app, store } = await build();
    const agent = store.addAgent(WS_A);
    const c = store.addCase(WS_A, agent.id);
    const before = (await app.inject({ method: 'GET', url: `/eval-cases/${c.id}` })).json().updated_at as string;

    const bad = await app.inject({ method: 'PATCH', url: `/eval-cases/${c.id}`, payload: { start_line: 99, end_line: 99 } });
    // the range meets no hunk line, so the save is refused
    expect(bad.statusCode).toBe(422);
    // the error names the offending field
    expect(bad.json().error.details.field).toBe('start_line');
    // a refused edit leaves the stored case untouched
    expect(store.cases.get(c.id)!.updated_at).toBe(before);

    const ok = await app.inject({ method: 'PATCH', url: `/eval-cases/${c.id}`, payload: { name: 'renamed', start_line: 1, end_line: 3 } });
    // a valid edit succeeds
    expect(ok.statusCode).toBe(200);
    // and moves updated_at strictly forward
    expect(ok.json().updated_at > before).toBe(true);
  });

  it('AC-64: invalid params and bodies get 422 with the field path; mass-assignment keys are stripped', async () => {
    const { app, store } = await build();
    const agent = store.addAgent(WS_A);
    const post = (payload: unknown) => app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-cases`, payload: payload as object });

    const badId = await app.inject({ method: 'GET', url: '/eval-cases/not-a-uuid' });
    // a non-uuid id is rejected before any lookup
    expect(badId.statusCode).toBe(422);
    const longName = await post(manualBody({ name: 'x'.repeat(121) }));
    // a 121-char name is rejected
    expect(longName.statusCode).toBe(422);
    // and the error carries the field path
    expect(JSON.stringify(longName.json().error.details)).toContain('name');
    const nul = await post(manualBody({ file: 'a\0.ts' }));
    // a NUL byte in `file` is rejected
    expect(nul.statusCode).toBe(422);
    const big = await post(manualBody({ input: { diff: 'é'.repeat(300_000), files: [], meta: {} } }));
    // a diff over 512 KiB in UTF-8 bytes is rejected even though it has fewer UTF-16 units
    expect(big.statusCode).toBe(422);
    expect(JSON.stringify(big.json().error.details)).toContain('diff');
    // none of the rejected bodies stored anything
    expect(store.cases.size).toBe(0);

    const mass = await post(manualBody({ id: 'forced-id', workspace_id: WS_B, agent_id: 'x', created_at: '1999-01-01T00:00:00Z' }));
    // a body with extra keys still succeeds (unknown keys are stripped, not trusted)
    expect(mass.statusCode).toBe(201);
    const stored = store.cases.get(mass.json().id)!;
    // the workspace comes from the auth port, never the body
    expect(stored.workspaceId).toBe(WS_A);
    // the owning agent comes from the path
    expect(stored.agent_id).toBe(agent.id);
    // client-supplied id / timestamps are ignored
    expect(stored.id).not.toBe('forced-id');
    expect(stored.created_at).not.toBe('1999-01-01T00:00:00Z');
  });
});

describe('eval runs API', () => {
  it('AC-22/29/43/65: start replies 202 queued, no cases -> 422 with no run, light payloads, no secrets in snapshots', async () => {
    const { app, store } = await build();
    const agent = store.addAgent(WS_A);
    const skill = store.addSkill(WS_A);
    agent.skillIds = [skill.id];

    const none = await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs` });
    // an agent without active cases cannot start a run
    expect(none.statusCode).toBe(422);
    expect(none.json().error.details.reason).toBe('no_active_cases');
    // AC-29: and no run row is created
    expect(store.runs.size).toBe(0);

    store.addCase(WS_A, agent.id, { name: 'draft only', status: 'draft' });
    store.addCase(WS_A, agent.id);
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs` });
    // AC-22: the start is accepted, not completed
    expect(res.statusCode).toBe(202);
    // the reply is the queued run with its versions; the draft case is not counted
    expect(res.json()).toMatchObject({ status: 'queued', case_count: 1, agent_id: agent.id });
    expect(res.json().prompt_version).toMatch(/\w+/);
    const runId = res.json().id as string;
    await doneRun(store, runId);

    const status = await app.inject({ method: 'GET', url: `/eval-runs/${runId}/status` });
    const list = await app.inject({ method: 'GET', url: `/agents/${agent.id}/eval-runs` });
    // the polling and list payloads carry no inputs, snapshots or findings
    expect(status.payload + list.payload).not.toMatch(/"(input|cases_snapshot|agent_config_snapshot|kept_findings|results)"/);
    // the status endpoint reports the finished run
    expect(status.json()).toMatchObject({ status: 'done', progress: { done: 1, total: 1 } });

    const detail = await app.inject({ method: 'GET', url: `/eval-runs/${runId}` });
    // AC-65: the config snapshot holds exactly the documented fields
    expect(Object.keys(detail.json().agent_config_snapshot).sort()).toEqual(
      ['agent_version', 'context', 'model', 'output_schema', 'provider', 'skills', 'strategy', 'system_prompt'],
    );
    // AC-65: the agent's credential-like field never reaches any stored or returned snapshot
    expect(detail.payload).not.toContain('SECRET');
    expect(JSON.stringify([...store.runs.values()])).not.toContain('SECRET');
    // AC-3 shape: one result per snapshotted case
    expect(detail.json().results).toHaveLength(detail.json().cases_snapshot.length);
  });

  it('AC-30: a missing provider key fails the run before any case and makes no model call', async () => {
    const { app, store, llm } = await build({ noKey: true });
    const agent = store.addAgent(WS_A);
    store.addCase(WS_A, agent.id);
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs` });
    await settled(store, res.json().id);
    // the run failed rather than hanging
    expect(store.runs.get(res.json().id)!.status).toBe('failed');
    // with the fixed missing-key reason (raw message is logged only)
    expect(store.runs.get(res.json().id)!.error).toBe('missing_api_key');
    // no model call was made
    expect(llm.calls).toBe(0);
  });

  it('AC-38/AC-42: one failing case is errored and excluded, the run still finishes; its unknown cost makes run cost null', async () => {
    const llm = new ScriptedLLM({ failOn: [0], respond: () => ({ findings: [finding('f', 'a.ts', 2, 2)] }) });
    const { app, store } = await build({ llm });
    const agent = store.addAgent(WS_A);
    store.addCase(WS_A, agent.id, { name: 'one' });
    store.addCase(WS_A, agent.id, { name: 'two' });
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs` });
    await doneRun(store, res.json().id);
    const detail = (await app.inject({ method: 'GET', url: `/eval-runs/${res.json().id}` })).json();
    // the run completes despite the failure
    expect(detail.status).toBe('done');
    // the failure is counted but not scored
    expect(detail.metrics).toMatchObject({ cases_errored: 1, cases_total: 2 });
    // the errored case keeps a fixed reason code
    expect(detail.results.filter((r: { errored: boolean }) => r.errored)[0].error).toBe('provider_error');
    // AC-42: an errored case has unknown usage, so the run cost is null rather than a partial sum
    expect(detail.cost_usd).toBeNull();
  });

  it('AC-39: when every case errors the run is failed with null rates and the first error', async () => {
    const llm = new ScriptedLLM({ failOn: [0, 1] });
    const { app, store } = await build({ llm });
    const agent = store.addAgent(WS_A);
    store.addCase(WS_A, agent.id, { name: 'one' });
    store.addCase(WS_A, agent.id, { name: 'two' });
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs` });
    await settled(store, res.json().id);
    const run = (await app.inject({ method: 'GET', url: `/eval-runs/${res.json().id}/status` })).json();
    // an all-errored run is failed, not done
    expect(run.status).toBe('failed');
    // the first error is the run's reason
    expect(run.error).toBe('provider_error');
    // rates are null, counts are kept
    expect(run.metrics).toMatchObject({ recall: null, precision: null, cases_errored: 2, cases_total: 2 });
  });

  it('AC-66: the 6th start in a minute is a 429; a second start while one is active is a 409 with the active run id', async () => {
    const limited = await build({ rateLimit: true });
    const agent = limited.store.addAgent(WS_A);
    limited.store.addCase(WS_A, agent.id);
    for (let i = 0; i < 5; i += 1) {
      const r = await limited.app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs` });
      // the first five starts are accepted
      expect(r.statusCode).toBe(202);
      await doneRun(limited.store, r.json().id);
    }
    const sixth = await limited.app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs` });
    // the sixth start inside the window is rate limited
    expect(sixth.statusCode).toBe(429);

    const llm = new ScriptedLLM();
    const held = await build({ llm });
    const a2 = held.store.addAgent(WS_A);
    held.store.addCase(WS_A, a2.id);
    llm.holdFrom(0);
    const first = await held.app.inject({ method: 'POST', url: `/agents/${a2.id}/eval-runs` });
    const second = await held.app.inject({ method: 'POST', url: `/agents/${a2.id}/eval-runs` });
    // only one queued/running run per agent
    expect(second.statusCode).toBe(409);
    // the conflict names the active run
    expect(second.json().error.details.active_run_id).toBe(first.json().id);
    llm.release();
    await doneRun(held.store, first.json().id);
  });

  it('AC-67: more than 100 active cases is refused with too_many_cases and creates no run', async () => {
    const { app, store } = await build();
    const agent = store.addAgent(WS_A);
    for (let i = 0; i < 101; i += 1) store.addCase(WS_A, agent.id, { name: `c${i}` });
    const res = await app.inject({ method: 'POST', url: `/agents/${agent.id}/eval-runs` });
    // the cap is enforced at start
    expect(res.statusCode).toBe(422);
    expect(res.json().error.details.reason).toBe('too_many_cases');
    // and nothing was created
    expect(store.runs.size).toBe(0);
  });
});

describe('eval access control and robustness', () => {
  it('AC-63: ids from another workspace are 404 on every route; AC-48 compare across agents is 422', async () => {
    const { app, store } = await build();
    const agent = store.addAgent(WS_A);
    const other = store.addAgent(WS_A, { name: 'Other' });
    const c = store.addCase(WS_A, agent.id);
    const f = store.addFinding(WS_A, agent.id).finding.id;
    const run = store.addRunningRun(WS_A, agent.id);
    run.status = 'done';
    const run2 = store.addRunningRun(WS_A, other.id);
    run2.status = 'done';
    const asB = { 'x-ws': WS_B };
    const routes: [string, string, unknown?][] = [
      ['GET', `/findings/${f}/eval-case-preview`],
      ['GET', `/agents/${agent.id}/eval-cases`],
      ['POST', `/agents/${agent.id}/eval-cases`, manualBody()],
      ['GET', `/eval-cases/${c.id}`],
      ['PATCH', `/eval-cases/${c.id}`, { name: 'x' }],
      ['DELETE', `/eval-cases/${c.id}`],
      ['POST', `/agents/${agent.id}/eval-runs`],
      ['GET', `/agents/${agent.id}/eval-runs`],
      ['GET', `/agents/${agent.id}/eval-summary`],
      ['GET', `/eval-runs/compare?a=${run.id}&b=${run.id}`],
      ['GET', `/eval-runs/${run.id}/status`],
      ['GET', `/eval-runs/${run.id}`],
    ];
    for (const [method, url, payload] of routes) {
      const res = await app.inject({ method: method as 'GET', url, headers: asB, ...(payload ? { payload: payload as object } : {}) });
      // the caller's workspace owns none of these ids, so every route answers 404
      expect(res.statusCode, `${method} ${url}`).toBe(404);
    }
    // nothing of workspace A was touched by the cross-workspace attempts
    expect(store.cases.has(c.id)).toBe(true);
    expect(store.runs.size).toBe(2);

    const cmp = await app.inject({ method: 'GET', url: `/eval-runs/compare?a=${run.id}&b=${run2.id}` });
    // AC-48: runs of different agents cannot be compared
    expect(cmp.statusCode).toBe(422);
    expect(cmp.json().error.details.reason).toBe('different_agents');
  });

  it('AC-68: the boot sweep is best-effort — the app still starts when the database is unreachable', async () => {
    const { app } = await build({ sweepThrows: true });
    // a failing sweep must not reject app.ready() (server boot)
    await expect(app.ready()).resolves.toBeDefined();
  });

  it('AC-68: booting the app marks queued/running runs failed (interrupted) and keeps their results', async () => {
    let runId = '';
    const { app, store } = await build({
      prepare: (s) => {
        const agent = s.addAgent(WS_A);
        const run = s.addRunningRun(WS_A, agent.id);
        runId = run.id;
        s.results.set(run.id, [{ frozen_case_id: s.id(), id: s.id() } as never]);
      },
    });
    // before boot the run is still running
    expect(store.runs.get(runId)!.status).toBe('running');
    await app.ready();
    // the onReady sweep fails it with the documented reason
    expect(store.runs.get(runId)).toMatchObject({ status: 'failed', error: 'interrupted' });
    // results already persisted survive the sweep
    expect(store.results.get(runId)).toHaveLength(1);
  });
});
