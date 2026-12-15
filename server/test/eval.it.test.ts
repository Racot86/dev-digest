// Covers: the eval pipeline against real Postgres (testcontainers) — run ONLY by `pnpm verify:l06:it`
// (skipped, not failed, when Docker is unavailable). A scripted provider stands in for the model.
//   - AC-4: a template eval_cases row that exists before migration 0015 becomes a draft with no owner
//   - AC-1/AC-2 (named): every case and completed-run field written is read back equal through the API
//   - AC-3: one result per snapshotted case
//   - AC-28: a run is observable mid-flight (running, 1 result, progress 1) before release
//   - AC-19 / cross-review #6: deleting a case mid-run does not break the run; results keep frozen ids
//   - AC-23a: another workspace's skill linked to the agent never enters the snapshot; a concurrent
//     prompt + skill edit lands fully in or fully out of the snapshot
//   - AC-56: seeding twice keeps the curated case count
//   - AC-66: two simultaneous starts give exactly one 202 and one 409 (real unique index)
//   - AC-69: deleting the source review keeps the case, nulls source_finding_id, and it still replays
//   - AC-70: deleting an agent deletes its cases, runs and results
//   - AC-68 (named): booting the app fails a leftover running run as `interrupted`, keeping its results
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { and, eq, inArray } from 'drizzle-orm';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { seed } from '../src/db/seed.js';
import { seedEvalCases } from '../src/db/seed-eval-cases.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';
import { datasetVersion, promptVersion } from '../src/modules/eval/versioning.js';
import { ScriptedLLM, SIMPLE_DIFF, finding } from './helpers/eval-fakes.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[eval.it] Docker not available — skipping integration tests.');
}

const MIGRATIONS = fileURLToPath(new URL('../src/db/migrations', import.meta.url));
const until = (fn: () => void | Promise<void>) => vi.waitFor(fn, { timeout: 20_000, interval: 25 });

d('eval pipeline (Postgres)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  const tmpDirs: string[] = [];

  beforeAll(async () => {
    pg = await startPg();
    workspaceId = (await seed(pg.handle.db)).workspaceId;
  });
  afterAll(async () => {
    for (const dir of tmpDirs) rmSync(dir, { recursive: true, force: true });
    await pg?.stop();
  });

  const db = () => pg.handle.db;

  async function makeApp(llm: ScriptedLLM) {
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    return buildApp({
      config,
      db: db(),
      overrides: { git: new MockGitClient(), github: new MockGitHubClient(), llm: { openrouter: llm } },
    });
  }
  type App = Awaited<ReturnType<typeof makeApp>>;

  async function createAgent(app: App, name: string, prompt = 'ORIGINAL PROMPT: review security.') {
    const res = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { name, provider: 'openrouter', model: 'scripted/model', system_prompt: prompt },
    });
    expect(res.statusCode).toBe(201);
    return res.json() as { id: string; version: number };
  }

  const caseBody = (over: Record<string, unknown> = {}) => ({
    source: 'manual',
    name: 'sql injection',
    expectation_kind: 'must_find',
    file: 'a.ts',
    start_line: 2,
    end_line: 2,
    severity: 'WARNING',
    category: 'bug',
    notes: 'a note',
    status: 'active',
    input: {
      diff: SIMPLE_DIFF,
      files: [{ path: 'a.ts', status: 'modified', additions: 1, deletions: 0 }],
      meta: { title: 'PR title', body: 'PR body', repo_full_name: 'o/r', pr_number: 7, base_sha: 'b1', head_sha: 'h2' },
    },
    ...over,
  });

  async function addCase(app: App, agentId: string, over: Record<string, unknown> = {}) {
    const res = await app.inject({ method: 'POST', url: `/agents/${agentId}/eval-cases`, payload: caseBody(over) });
    expect(res.statusCode).toBe(201);
    return res.json() as Record<string, any>;
  }

  async function startRun(app: App, agentId: string) {
    const res = await app.inject({ method: 'POST', url: `/agents/${agentId}/eval-runs` });
    return res;
  }

  const runStatus = async (app: App, id: string) => (await app.inject({ method: 'GET', url: `/eval-runs/${id}/status` })).json();
  const waitTerminal = (app: App, id: string) =>
    until(async () => expect(['done', 'failed']).toContain((await runStatus(app, id)).status));

  const hit = () => new ScriptedLLM({ respond: () => ({ findings: [finding('f1', 'a.ts', 2, 2)] }) });

  it('AC-4: a template row present before migration 0015 becomes a draft without an owner after it', async () => {
    // Build a throwaway database migrated only up to 0014 (journal truncated in a temp copy).
    const dir = mkdtempSync(join(tmpdir(), 'eval-upgrade-'));
    tmpDirs.push(dir);
    cpSync(MIGRATIONS, dir, { recursive: true });
    const journalPath = join(dir, 'meta', '_journal.json');
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { idx: number }[] };
    journal.entries = journal.entries.filter((e) => e.idx <= 14);
    writeFileSync(journalPath, JSON.stringify(journal));

    const admin = postgres(pg.url, { max: 1 });
    await admin.unsafe('CREATE DATABASE upgrade_test');
    await admin.end({ timeout: 5 });
    const url = new URL(pg.url);
    url.pathname = '/upgrade_test';
    const sql = postgres(url.toString(), { max: 1 });
    try {
      await sql`CREATE EXTENSION IF NOT EXISTS vector`;
      await migrate(drizzle(sql), { migrationsFolder: dir });
      const [ws] = await sql`INSERT INTO workspaces (name) VALUES ('legacy') RETURNING id`;
      await sql`INSERT INTO eval_cases (workspace_id, owner_kind, owner_id, name, input_diff)
                VALUES (${ws!.id}, 'skill', gen_random_uuid(), 'legacy template case', 'diff')`;
      await runMigrations(url.toString());
      const [row] = await sql`SELECT name, status, agent_id, expectation_kind, source_kind FROM eval_cases`;
      // the legacy row survives the upgrade
      expect(row!.name).toBe('legacy template case');
      // and is a draft, so it never joins a run
      expect(row!.status).toBe('draft');
      // it has no owning agent or expectation until a user completes it
      expect([row!.agent_id, row!.expectation_kind]).toEqual([null, null]);
      // and it is marked manual
      expect(row!.source_kind).toBe('manual');
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  it('AC-1/AC-2/AC-3 (named): a written case and a completed run read back field-for-field through the API', async () => {
    const llm = hit();
    const app = await makeApp(llm);
    const agent = await createAgent(app, 'Round trip agent');
    const body = caseBody();
    const created = await addCase(app, agent.id);
    const read = (await app.inject({ method: 'GET', url: `/eval-cases/${created.id}` })).json();

    const expectedCase = {
      id: created.id,
      agent_id: agent.id,
      name: body.name,
      expectation_kind: 'must_find',
      file: 'a.ts',
      start_line: 2,
      end_line: 2,
      severity: 'WARNING',
      category: 'bug',
      input: body.input,
      source_kind: 'manual',
      source_finding_id: null,
      source_pr_id: null,
      source_head_sha: null,
      status: 'active',
      notes: 'a note',
      created_at: expect.any(String),
      updated_at: expect.any(String),
      last_outcome: null,
    };
    // AC-1: every stored case field equals what was written (create response and a fresh read)
    expect(created).toEqual(expectedCase);
    expect(read).toEqual(expectedCase);

    const start = await startRun(app, agent.id);
    expect(start.statusCode).toBe(202);
    const runId = start.json().id as string;
    await waitTerminal(app, runId);
    const detail = (await app.inject({ method: 'GET', url: `/eval-runs/${runId}` })).json();

    const { last_outcome: _lo, ...caseWithoutOutcome } = expectedCase;
    const snapshotCase = { ...caseWithoutOutcome, input: { files: body.input.files, meta: body.input.meta } };
    const frozen = {
      id: created.id, name: body.name, expectation_kind: 'must_find' as const, file: 'a.ts', start_line: 2, end_line: 2,
      severity: 'WARNING' as const, category: 'bug' as const, input: body.input,
    };
    // AC-2: every run field equals what the executor computed and persisted
    expect(detail).toEqual({
      id: runId,
      agent_id: agent.id,
      agent_name: 'Round trip agent',
      status: 'done',
      provider: 'openrouter',
      model: 'scripted/model',
      prompt_version: promptVersion('ORIGINAL PROMPT: review security.', []),
      agent_version: 1,
      dataset_version: datasetVersion([frozen]),
      case_count: 1,
      trials: 1,
      metrics: {
        recall: 1, precision: 1, grounding_pass_rate: 1, invalid_citation_count: 0, true_positives: 1,
        false_positives: 0, unlabelled_findings: 0, duplicate_findings: 0, cases_passed: 1, cases_total: 1, cases_errored: 0,
      },
      cost_usd: 0.001,
      tokens_in: 10,
      tokens_out: 5,
      started_at: expect.any(String),
      finished_at: expect.any(String),
      duration_ms: expect.any(Number),
      progress: { done: 1, total: 1 },
      error: null,
      agent_config_snapshot: {
        provider: 'openrouter', model: 'scripted/model', strategy: 'single-pass',
        system_prompt: 'ORIGINAL PROMPT: review security.', output_schema: null, agent_version: 1, skills: [], context: 'diff_only',
      },
      cases_snapshot: [snapshotCase],
      results: [
        {
          id: expect.any(String),
          frozen_case_id: created.id,
          case_deleted: false,
          case_snapshot: snapshotCase,
          kept_findings: [expect.objectContaining({ file: 'a.ts', start_line: 2, end_line: 2 })],
          dropped_findings: [],
          matched: true,
          matched_finding_ids: [expect.any(String)],
          false_positive_count: 0,
          duplicate_count: 0,
          unlabelled_count: 0,
          citation_valid_count: 1,
          citation_invalid_count: 0,
          passed: true,
          errored: false,
          error: null,
          cost_usd: 0.001,
          tokens_in: 10,
          tokens_out: 5,
          duration_ms: expect.any(Number),
        },
      ],
    });
    // AC-3: exactly one result per snapshotted case
    expect(detail.results).toHaveLength(detail.cases_snapshot.length);
    await app.close();
  });

  it('AC-28 / AC-19: a run is observable mid-flight, and deleting a case mid-run keeps its result', async () => {
    const llm = new ScriptedLLM({ respond: () => ({ findings: [finding('f1', 'a.ts', 2, 2)] }) });
    const app = await makeApp(llm);
    const agent = await createAgent(app, 'Mid-run agent');
    const cases = [];
    for (const n of ['one', 'two', 'three']) cases.push(await addCase(app, agent.id, { name: n }));
    llm.holdFrom(1);
    const runId = (await startRun(app, agent.id)).json().id as string;

    await until(async () => expect((await runStatus(app, runId)).progress.done).toBe(1));
    const mid = await runStatus(app, runId);
    // before release the run is running with exactly one persisted result
    expect(mid.status).toBe('running');
    const midDetail = (await app.inject({ method: 'GET', url: `/eval-runs/${runId}` })).json();
    expect(midDetail.results).toHaveLength(1);

    // a case whose result is not yet written is deleted mid-run
    const pending = cases.find((c) => c.id !== midDetail.results[0].frozen_case_id)!;
    expect((await app.inject({ method: 'DELETE', url: `/eval-cases/${pending.id}` })).statusCode).toBe(204);
    llm.release();
    await waitTerminal(app, runId);

    const detail = (await app.inject({ method: 'GET', url: `/eval-runs/${runId}` })).json();
    // the run still completes over its full snapshot
    expect(detail.status).toBe('done');
    expect(detail.results).toHaveLength(3);
    const gone = detail.results.find((r: { frozen_case_id: string }) => r.frozen_case_id === pending.id);
    // the deleted case's result survives under its frozen id and is flagged as no longer live
    expect(gone.case_deleted).toBe(true);
    await app.close();
  });

  it('AC-23a: a skill from another workspace never enters the snapshot; concurrent edits land fully in or out', async () => {
    const llm = new ScriptedLLM();
    const app = await makeApp(llm);
    const agent = await createAgent(app, 'Snapshot agent', 'PROMPT-0');
    await addCase(app, agent.id);
    const [wsB] = await db().insert(t.workspaces).values({ name: 'other' }).returning();
    const mkSkill = async (ws: string, name: string, body: string) =>
      (await db().insert(t.skills).values({ workspaceId: ws, name, description: 'd', type: 'custom', source: 'manual', body }).returning())[0]!;
    const own = await mkSkill(workspaceId, 'own skill', 'BODY-0');
    const foreign = await mkSkill(wsB!.id, 'foreign skill', 'FOREIGN BODY');
    await db().insert(t.agentSkills).values([
      { agentId: agent.id, skillId: own.id, order: 0 },
      { agentId: agent.id, skillId: foreign.id, order: 1 },
    ]);

    const first = await startRun(app, agent.id);
    await waitTerminal(app, first.json().id);
    const snap = (await app.inject({ method: 'GET', url: `/eval-runs/${first.json().id}` })).json().agent_config_snapshot;
    // only the same-workspace skill is snapshotted
    expect(snap.skills.map((s: { name: string }) => s.name)).toEqual(['own skill']);
    // and the foreign body is nowhere in the stored snapshot
    expect(JSON.stringify(snap)).not.toContain('FOREIGN BODY');

    // concurrent prompt + skill edit (one transaction) while a run starts: all-old or all-new
    for (let i = 1; i <= 6; i += 1) {
      const edit = db().transaction(async (tx) => {
        await tx.update(t.agents).set({ systemPrompt: `PROMPT-${i}` }).where(eq(t.agents.id, agent.id));
        await tx.update(t.skills).set({ body: `BODY-${i}` }).where(eq(t.skills.id, own.id));
      });
      const [res] = await Promise.all([startRun(app, agent.id), edit]);
      expect(res.statusCode).toBe(202);
      await waitTerminal(app, res.json().id);
      const cfg = (await app.inject({ method: 'GET', url: `/eval-runs/${res.json().id}` })).json().agent_config_snapshot;
      const promptN = (cfg.system_prompt as string).replace('PROMPT-', '');
      const bodyN = (cfg.skills[0].body as string).replace('BODY-', '');
      // the prompt and the skill body come from the same database state
      expect(promptN).toBe(bodyN);
    }
    await app.close();
  });

  it('AC-56: seeding the curated set twice does not duplicate cases', async () => {
    const countSecurity = async () => {
      const [agent] = await db().select().from(t.agents).where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.name, 'Security Reviewer')));
      return db().select().from(t.evalCases).where(eq(t.evalCases.agentId, agent!.id));
    };
    const before = await countSecurity();
    const inserted = await seedEvalCases(db(), workspaceId);
    const after = await countSecurity();
    // a second seed run inserts nothing
    expect(inserted).toBe(0);
    // so the case count is unchanged
    expect(after).toHaveLength(before.length);
    // the curated set meets the size and kind floor and is active
    expect(after.filter((c) => c.status === 'active' && c.expectationKind === 'must_find').length).toBeGreaterThanOrEqual(5);
    expect(after.filter((c) => c.status === 'active' && c.expectationKind === 'must_not_flag').length).toBeGreaterThanOrEqual(3);
  });

  it('AC-66: two simultaneous starts give exactly one 202 and one 409 (real unique index)', async () => {
    const llm = new ScriptedLLM();
    const app = await makeApp(llm);
    const agent = await createAgent(app, 'Race agent');
    await addCase(app, agent.id);
    llm.holdFrom(0);
    const [a, b] = await Promise.all([startRun(app, agent.id), startRun(app, agent.id)]);
    const codes = [a.statusCode, b.statusCode].sort();
    // exactly one winner and one conflict
    expect(codes).toEqual([202, 409]);
    const winner = a.statusCode === 202 ? a : b;
    const loser = a.statusCode === 202 ? b : a;
    // the conflict points at the winning run
    expect(loser.json().error.details.active_run_id).toBe(winner.json().id);
    llm.release();
    await waitTerminal(app, winner.json().id);
    await app.close();
  });

  it('AC-69: deleting the source review keeps the case, nulls source_finding_id, and it still replays', async () => {
    const llm = hit();
    const app = await makeApp(llm);
    const agent = await createAgent(app, 'Provenance agent');
    const [repo] = await db().insert(t.repos).values({ workspaceId, owner: 'acme', name: 'prov', fullName: 'acme/prov' }).returning();
    const [pr] = await db().insert(t.pullRequests).values({
      workspaceId, repoId: repo!.id, number: 9, title: 'PR 9', author: 'a', branch: 'f', base: 'main', headSha: 'h2',
      additions: 1, deletions: 0, filesCount: 1, status: 'needs_review', body: null,
    }).returning();
    await db().insert(t.prFiles).values({ prId: pr!.id, path: 'a.ts', additions: 1, deletions: 0, patch: '@@ -1,2 +1,3 @@\n a\n+b\n c' });
    const [review] = await db().insert(t.reviews).values({ workspaceId, prId: pr!.id, agentId: agent.id, kind: 'review' }).returning();
    const [f] = await db().insert(t.findings).values({
      reviewId: review!.id, file: 'a.ts', startLine: 2, endLine: 2, severity: 'WARNING', category: 'bug', title: 'T', rationale: 'r',
      confidence: 0.9, acceptedAt: new Date('2026-12-01T00:00:00Z'),
    }).returning();

    const created = await app.inject({
      method: 'POST', url: `/agents/${agent.id}/eval-cases`,
      payload: { source: 'finding', source_finding_id: f!.id, name: 'from finding', expectation_kind: 'must_find', file: 'a.ts', start_line: 2, end_line: 2, status: 'active' },
    });
    expect(created.statusCode).toBe(201);
    await db().delete(t.reviews).where(eq(t.reviews.id, review!.id));

    const read = (await app.inject({ method: 'GET', url: `/eval-cases/${created.json().id}` })).json();
    // the case survives the deletion of its source review
    expect(read.id).toBe(created.json().id);
    // the link is nulled, but the case is still marked finding-sourced
    expect([read.source_finding_id, read.source_kind]).toEqual([null, 'finding']);
    const run = await startRun(app, agent.id);
    await waitTerminal(app, run.json().id);
    // and it still replays from its stored input
    expect((await runStatus(app, run.json().id)).status).toBe('done');
    await app.close();
  });

  it('AC-70: deleting an agent deletes its cases, runs and results', async () => {
    const llm = hit();
    const app = await makeApp(llm);
    const agent = await createAgent(app, 'Doomed agent');
    await addCase(app, agent.id);
    const run = await startRun(app, agent.id);
    await waitTerminal(app, run.json().id);
    const del = await app.inject({ method: 'DELETE', url: `/agents/${agent.id}` });
    // the agent is deleted
    expect(del.statusCode).toBe(200);
    // its cases are gone
    expect(await db().select().from(t.evalCases).where(eq(t.evalCases.agentId, agent.id))).toHaveLength(0);
    // its runs are gone
    expect(await db().select().from(t.evalSuiteRuns).where(eq(t.evalSuiteRuns.agentId, agent.id))).toHaveLength(0);
    // and so are the per-case results of those runs
    expect(await db().select().from(t.evalCaseResults).where(inArray(t.evalCaseResults.runId, [run.json().id]))).toHaveLength(0);
    await app.close();
  });

  it('AC-68 (named): booting the app fails a leftover running run as interrupted and keeps its results', async () => {
    const llm = new ScriptedLLM();
    const setup = await makeApp(llm);
    const agent = await createAgent(setup, 'Interrupted agent');
    await setup.close();
    const [run] = await db().insert(t.evalSuiteRuns).values({
      workspaceId, agentId: agent.id, status: 'running', provider: 'openrouter', model: 'm', caseCount: 2, progressDone: 1,
    }).returning();
    await db().insert(t.evalCaseResults).values({ runId: run!.id, frozenCaseId: agent.id, passed: true });

    const app = await makeApp(llm);
    await app.ready();
    const [after] = await db().select().from(t.evalSuiteRuns).where(eq(t.evalSuiteRuns.id, run!.id));
    // the leftover run is failed with the documented reason
    expect([after!.status, after!.error]).toEqual(['failed', 'interrupted']);
    // and the result already persisted is kept
    expect(await db().select().from(t.evalCaseResults).where(eq(t.evalCaseResults.runId, run!.id))).toHaveLength(1);
    await app.close();
  });
});
