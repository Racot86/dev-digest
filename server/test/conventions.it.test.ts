import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { ConventionCandidate, ConventionExtractResult, Skill } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockGitClient } from '../src/adapters/mocks.js';
import type { RepoIntel } from '../src/modules/repo-intel/types.js';
import { EXTRACTION_SCHEMA_NAME } from '../src/modules/conventions/constants.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const FILES: Record<string, string> = {
  'src/errors.ts': [
    'export class NotFoundError extends AppError {',
    '  constructor(message = "Not found") {',
    "    super('not_found', message, 404);",
    '  }',
    '}',
  ].join('\n'),
  'src/routes.ts': [
    "import { getContext } from '../_shared/context.js';",
    '',
    "app.get('/skills', async (req) => {",
    '  const { workspaceId } = await getContext(app.container, req);',
    '  return service.list(workspaceId);',
    '});',
  ].join('\n'),
  'tsconfig.json': '{ "compilerOptions": { "strict": true, "module": "NodeNext" } }',
};

/** Model answer: 3 real candidates, 1 invented snippet, 1 unknown file, 1 duplicate rule. */
const FIRST_ANSWER = {
  conventions: [
    { rule: 'Throw AppError subclasses instead of bare Error.', evidence_path: 'src/errors.ts', evidence_snippet: 'export class NotFoundError extends AppError {', confidence: 0.9 },
    { rule: 'Resolve the workspace with getContext in every route.', evidence_path: 'src/routes.ts', evidence_snippet: '  const { workspaceId } = await getContext(app.container, req);', confidence: 0.8 },
    { rule: 'Relative imports carry the .js extension.', evidence_path: 'src/routes.ts', evidence_snippet: "import { getContext } from '../_shared/context.js';", confidence: 0.7 },
    { rule: 'Wrap handlers in tryCatch().', evidence_path: 'src/routes.ts', evidence_snippet: 'return tryCatch(() => service.list());', confidence: 0.9 },
    { rule: 'Log through pino.', evidence_path: 'src/logger.ts', evidence_snippet: 'export const logger = pino();', confidence: 0.9 },
    { rule: 'throw apperror subclasses instead of bare error', evidence_path: 'src/errors.ts', evidence_snippet: "super('not_found', message, 404);", confidence: 0.5 },
  ],
};

/** Second run repeats two decided rules and adds one new one. */
const SECOND_ANSWER = {
  conventions: [
    FIRST_ANSWER.conventions[0],
    FIRST_ANSWER.conventions[2],
    { rule: 'Compile in strict mode.', evidence_path: 'tsconfig.json', evidence_snippet: '"strict": true', confidence: 0.6 },
  ],
};

d('Conventions Extractor (Testcontainers pg, mock LLM)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let repoId: string;
  const sampled: { repoId: string; n: number }[] = [];

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'api', fullName: 'acme/api' })
      .returning();
    repoId = repo!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function appWith(answer: unknown) {
    const llm = new MockLLMProvider('openai', {
      structuredBySchema: { [EXTRACTION_SCHEMA_NAME]: answer },
    });
    const repoIntel = {
      getConventionSamples: async (id: string, n: number) => {
        sampled.push({ repoId: id, n });
        return ['src/errors.ts', 'src/routes.ts'];
      },
    } as unknown as RepoIntel;
    return buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: { git: new MockGitClient({ files: FILES }), llm: { openai: llm }, repoIntel },
    }).then((app) => ({ app, llm }));
  }

  it('extract → grounded candidates only, one model call, files picked by repo-intel', async () => {
    const { app, llm } = await appWith(FIRST_ANSWER);

    const empty = await app.inject({ method: 'GET', url: `/repos/${repoId}/conventions` });
    expect(empty.json()).toEqual([]);

    const res = await app.inject({ method: 'POST', url: `/repos/${repoId}/conventions/extract` });
    expect(res.statusCode).toBe(200);
    const body = res.json() as ConventionExtractResult;

    expect(body.candidates.map((c) => c.rule)).toEqual([
      'Throw AppError subclasses instead of bare Error.',
      'Resolve the workspace with getContext in every route.',
      'Relative imports carry the .js extension.',
    ]);
    expect(body.stats).toMatchObject({
      sampled_files: 3, // 2 ranked sources + tsconfig.json
      proposed: 6,
      grounded: 3,
      dropped_ungrounded: 2,
      dropped_duplicate: 1,
    });
    // evidence is real: line range located by code
    expect(body.candidates[1]).toMatchObject({
      evidence_path: 'src/routes.ts',
      evidence_start_line: 4,
      evidence_end_line: 4,
      status: 'pending',
      accepted: false,
    });

    expect(sampled).toEqual([{ repoId, n: 12 }]);
    const calls = llm.calls.filter((c) => c.method === 'completeStructured');
    expect(calls).toHaveLength(1);
    const prompt = JSON.stringify(calls[0]!.req);
    expect(prompt).toContain('src/errors.ts');
    expect(prompt).toContain('tsconfig.json');
    await app.close();
  });

  it('accept / reject / edit → skill from accepted only, saved as convention + extracted', async () => {
    const { app } = await appWith(FIRST_ANSWER);
    const list = (await app.inject({ method: 'GET', url: `/repos/${repoId}/conventions` })).json() as ConventionCandidate[];
    const [errors, context, imports] = list;

    const accept = async (id: string) =>
      app.inject({ method: 'PATCH', url: `/conventions/${id}`, payload: { status: 'accepted' } });
    expect((await accept(errors!.id)).json()).toMatchObject({ status: 'accepted', accepted: true });
    await accept(context!.id);
    const rejected = await app.inject({ method: 'PATCH', url: `/conventions/${imports!.id}`, payload: { status: 'rejected' } });
    expect(rejected.json()).toMatchObject({ status: 'rejected', accepted: false });

    const edited = await app.inject({
      method: 'PATCH',
      url: `/conventions/${context!.id}`,
      payload: { rule: 'Every route resolves its workspace via getContext().' },
    });
    expect(edited.json()).toMatchObject({ rule: 'Every route resolves its workspace via getContext().', status: 'accepted' });

    const draftRes = await app.inject({ method: 'POST', url: `/repos/${repoId}/conventions/skill-draft`, payload: {} });
    expect(draftRes.statusCode).toBe(200);
    const draft = draftRes.json() as { name: string; description: string; body: string; convention_ids: string[] };
    expect(draft.name).toBe('repo-conventions');
    expect(draft.body).toContain('Throw AppError subclasses instead of bare Error.');
    expect(draft.body).toContain('Every route resolves its workspace via getContext().');
    expect(draft.body).not.toContain('Relative imports carry the .js extension.');
    expect(draft.convention_ids.sort()).toEqual([errors!.id, context!.id].sort());

    // a rejected candidate cannot be smuggled into a skill
    const smuggled = await app.inject({
      method: 'POST',
      url: `/repos/${repoId}/conventions/skill`,
      payload: { name: 'x', description: '', body: 'x', convention_ids: [imports!.id] },
    });
    expect(smuggled.statusCode).toBe(422);

    const created = await app.inject({
      method: 'POST',
      url: `/repos/${repoId}/conventions/skill`,
      payload: { ...draft, body: draft.body + '\nEdited by hand.' },
    });
    expect(created.statusCode).toBe(201);
    const skill = created.json() as Skill;
    expect(skill).toMatchObject({ name: 'repo-conventions', type: 'convention', source: 'extracted', enabled: true });
    expect(skill.body).toContain('Edited by hand.');
    expect(skill.evidence_files?.sort()).toEqual(['src/errors.ts', 'src/routes.ts']);

    // several skills from one scan: a second one from a single accepted convention
    const single = await app.inject({ method: 'POST', url: `/repos/${repoId}/conventions/skill-draft`, payload: { convention_ids: [errors!.id] } });
    expect((single.json() as { convention_ids: string[] }).convention_ids).toEqual([errors!.id]);

    // the extracted skill links to an agent through the lab's mechanism
    const agents = (await app.inject({ method: 'GET', url: '/agents' })).json() as { id: string }[];
    const link = await app.inject({ method: 'POST', url: `/agents/${agents[0]!.id}/skills`, payload: { skill_ids: [skill.id] } });
    expect(link.statusCode).toBeLessThan(300);
    const links = (await app.inject({ method: 'GET', url: `/agents/${agents[0]!.id}/skills` })).json() as { skill_id: string }[];
    expect(links.map((l) => l.skill_id)).toContain(skill.id);
    // the skills list reports how many agents each skill is linked to
    const listed = (await app.inject({ method: 'GET', url: '/skills' })).json() as Skill[];
    expect(listed.find((x) => x.id === skill.id)?.agent_count).toBe(1);
    expect(listed.filter((x) => x.id !== skill.id).every((x) => typeof x.agent_count === 'number')).toBe(true);
    await app.close();
  });

  it('re-scan keeps decisions and does not duplicate decided rules', async () => {
    const { app } = await appWith(SECOND_ANSWER);
    const res = await app.inject({ method: 'POST', url: `/repos/${repoId}/conventions/extract` });
    const body = res.json() as ConventionExtractResult;

    expect(body.stats).toMatchObject({ proposed: 3, grounded: 1, dropped_duplicate: 2 });
    const byStatus = (s: string) => body.candidates.filter((c) => c.status === s).map((c) => c.rule);
    expect(byStatus('accepted')).toHaveLength(2);
    expect(byStatus('rejected')).toEqual(['Relative imports carry the .js extension.']);
    expect(byStatus('pending')).toEqual(['Compile in strict mode.']);
    expect(new Set(body.candidates.map((c) => c.rule)).size).toBe(body.candidates.length);
    await app.close();
  });

  it('a failing model call → 502 with a readable message, candidates untouched', async () => {
    const before = await pg.handle.db.select().from(t.conventions);
    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        git: new MockGitClient({ files: FILES }),
        // fixture does not fit the schema → the mock throws, like a provider error
        llm: { openai: new MockLLMProvider('openai', { structured: { conventions: 'nope' } }) },
        repoIntel: { getConventionSamples: async () => ['src/errors.ts'] } as unknown as RepoIntel,
      },
    });
    const res = await app.inject({ method: 'POST', url: `/repos/${repoId}/conventions/extract` });
    expect(res.statusCode).toBe(502);
    expect(res.json().error.message).toContain('Feature Models');
    expect(await pg.handle.db.select().from(t.conventions)).toHaveLength(before.length);
    await app.close();
  });

  it('unknown repo → 404; nothing to sample → 422 without calling the model', async () => {
    const { app, llm } = await appWith(FIRST_ANSWER);
    const missing = await app.inject({ method: 'POST', url: '/repos/00000000-0000-4000-8000-000000000000/conventions/extract' });
    expect(missing.statusCode).toBe(404);
    await app.close();

    const bare = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        git: new MockGitClient({ files: {} }),
        llm: { openai: llm },
        repoIntel: { getConventionSamples: async () => [] } as unknown as RepoIntel,
      },
    });
    const res = await bare.inject({ method: 'POST', url: `/repos/${repoId}/conventions/extract` });
    expect(res.statusCode).toBe(422);
    expect(llm.calls.filter((c) => c.method === 'completeStructured')).toHaveLength(0);
    await bare.close();
  });
});
