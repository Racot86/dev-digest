import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import * as t from '../src/db/schema.js';
import { createBriefFacts, parseIssueRefsInOrder, type BriefFactsContainer } from '../src/modules/brief/facts.js';
import type { BriefPr } from '../src/modules/brief/types.js';

const WS = 'ws';
const REPO = { owner: 'acme', name: 'app' };

/** Table-keyed fake of the drizzle select chain: `from(table)` decides the rows. */
function fakeDb(rows: { intent?: unknown; files?: { path: string }[] }) {
  const chain = (result: unknown[]) => {
    const c: Record<string, unknown> = {};
    for (const m of ['innerJoin', 'where', 'orderBy', 'limit']) c[m] = () => c;
    c.then = (res: (v: unknown[]) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej);
    return c;
  };
  return {
    select: () => ({
      from: (table: unknown) => {
        if (table === t.prIntent) return chain(rows.intent ? [rows.intent] : []);
        if (table === t.pullRequests) return chain([{ repoId: 'repo-1' }]);
        if (table === t.prFiles) return chain(rows.files ?? [{ path: 'src/a.ts' }]);
        return chain([]);
      },
    }),
  };
}

const intentRow = { intent: 'Do X', inScope: ['a'], outOfScope: [], missingContext: [] };

const agent = (id: string, ms: number, docs: string[]) => ({
  id,
  createdAt: new Date(ms),
  attachedDocPaths: docs,
});
const skill = (enabled: boolean, docs: string[]) => ({ skill: { enabled, attachedDocPaths: docs } });

let clone: string;
beforeAll(async () => {
  clone = await fs.mkdtemp(path.join(os.tmpdir(), 'brief-facts-'));
  await fs.mkdir(path.join(clone, 'docs'));
  await fs.writeFile(path.join(clone, 'docs/agent.md'), 'AGENT DOC');
  await fs.writeFile(path.join(clone, 'docs/skill.md'), 'SKILL DOC');
  await fs.writeFile(path.join(clone, 'docs/off.md'), 'DISABLED SKILL DOC');
});
afterAll(async () => {
  await fs.rm(clone, { recursive: true, force: true });
});

function setup(
  o: {
    db?: ReturnType<typeof fakeDb>;
    agents?: ReturnType<typeof agent>[];
    skillsByAgent?: Record<string, ReturnType<typeof skill>[]>;
    blast?: () => Promise<unknown>;
    clonePath?: string;
    getIssue?: (r: unknown, n: number) => Promise<unknown>;
    githubFails?: boolean;
  } = {},
) {
  const getIssue = vi.fn(o.getIssue ?? (async () => ({ title: 'Issue', body: 'b' })));
  const repoIntel = {
    getBlastRadius: vi.fn(
      o.blast ??
        (async () => ({ changedSymbols: [], callers: [], impactedEndpoints: [], degraded: true, reason: 'no_data' })),
    ),
    getIndexState: vi.fn(async () => ({ status: 'none' })),
    getBlastLimits: () => ({ maxCallersPerSymbol: 20, bfsDepth: 2 }),
  };
  const llm = vi.fn(() => {
    throw new Error('facts must not touch a model');
  });
  const container = {
    db: o.db ?? fakeDb({ intent: intentRow }),
    config: { repoIntelEnabled: true },
    repoIntel,
    llm,
    github: o.githubFails
      ? async () => {
          throw new Error('no token');
        }
      : async () => ({ getIssue }),
    git: { clonePathFor: () => o.clonePath ?? clone },
    agentsRepo: {
      listEnabled: async () => o.agents ?? [],
      linkedSkills: async (id: string) => o.skillsByAgent?.[id] ?? [],
    },
  } as unknown as BriefFactsContainer;
  const log = { info: vi.fn(), warn: vi.fn() };
  const pr: BriefPr = {
    id: 'pr-1',
    repoId: 'repo-1',
    ...REPO,
    title: 'T',
    body: null,
    headSha: 'abc',
    files: [{ path: 'src/a.ts', additions: 3, deletions: 1 }],
  };
  return { facts: createBriefFacts(container), pr, log, getIssue, repoIntel, llm };
}

describe('createBriefFacts.collect', () => {
  it('AC-31: unions agent + enabled-skill docs, ignores disabled skills, dedupes first-wins, records a stale path', async () => {
    const { facts, pr, log } = setup({
      agents: [agent('b', 2000, ['docs/skill.md', 'docs/gone.md']), agent('a', 1000, ['docs/agent.md'])],
      skillsByAgent: {
        a: [skill(true, ['docs/skill.md']), skill(false, ['docs/off.md'])],
        b: [],
      },
    });
    const r = await facts.collect(WS, pr, log);
    // agent `a` is older -> first; its skill's docs/skill.md wins over b's duplicate
    expect(r.specs.map((s) => s.path)).toEqual(['docs/agent.md', 'docs/skill.md']);
    expect(r.specs.map((s) => s.text)).toEqual(['AGENT DOC', 'SKILL DOC']);
    expect(r.specs.some((s) => s.text.includes('DISABLED'))).toBe(false);
    expect(r.missing).toContainEqual({ source: 'docs/gone.md', reason: 'not_found' });
  });

  it('a path escaping the clone is recorded as blocked, not read', async () => {
    const { facts, pr, log } = setup({ agents: [agent('a', 1, ['../outside.md', '/etc/passwd'])] });
    const r = await facts.collect(WS, pr, log);
    expect(r.specs).toEqual([]);
    expect(r.missing).toEqual(
      expect.arrayContaining([
        { source: '../outside.md', reason: 'blocked' },
        { source: '/etc/passwd', reason: 'blocked' },
      ]),
    );
  });

  it('AC-6: no stored intent and no attached docs -> intent + specs missing, degraded blast still present', async () => {
    const { facts, pr, log } = setup({ db: fakeDb({}) });
    const r = await facts.collect(WS, pr, log);
    expect(r.intent).toBeNull();
    expect(r.specs).toEqual([]);
    expect(r.blast).not.toBeNull();
    expect(r.blast!.degraded).toBe(true);
    expect(r.missing).toEqual(
      expect.arrayContaining([
        { source: 'intent', reason: 'not_stored' },
        { source: 'specs', reason: 'none_attached' },
        { source: 'linked_issue', reason: 'no_linked_issue' },
      ]),
    );
    expect(r.missing.some((m) => m.source === 'blast')).toBe(false);
  });

  it('AC-6: a stored intent is returned as-is; a throwing blast becomes a `blast` missing entry', async () => {
    const { facts, pr, log } = setup({
      blast: async () => {
        throw new Error('index exploded');
      },
    });
    const r = await facts.collect(WS, pr, log);
    expect(r.intent).toEqual({ intent: 'Do X', in_scope: ['a'], out_of_scope: [] });
    expect(r.blast).toBeNull();
    expect(r.missing).toContainEqual({ source: 'blast', reason: 'no_data' });
    expect(log.warn).toHaveBeenCalled();
  });

  it('absent clone -> specs clone_absent', async () => {
    const { facts, pr, log } = setup({
      agents: [agent('a', 1, ['docs/agent.md'])],
      clonePath: path.join(clone, 'does-not-exist'),
    });
    const r = await facts.collect(WS, pr, log);
    expect(r.specs).toEqual([]);
    expect(r.missing).toContainEqual({ source: 'specs', reason: 'clone_absent' });
  });

  it('AC-32: never touches a model, and only the stored intent is read', async () => {
    const { facts, pr, log, llm } = setup({ db: fakeDb({}) });
    await facts.collect(WS, pr, log);
    expect(llm).not.toHaveBeenCalled();
  });

  it('uses the first resolvable linked issue only, skipping failures and PRs', async () => {
    const getIssue = async (_r: unknown, n: number) => {
      if (n === 1) throw new Error('404');
      if (n === 2) return { title: 'A PR', body: 'x', pull_request: {} };
      return { title: `Issue ${n}`, body: null };
    };
    const { facts, pr, log, getIssue: spy } = setup({ getIssue });
    const r = await facts.collect(WS, { ...pr, body: 'Fixes #1, see #2, closes #3 and #4' }, log);
    expect(r.linkedIssue).toEqual({ title: 'Issue 3', body: null });
    expect(spy.mock.calls.map((c) => c[1])).toEqual([1, 2, 3]);
  });

  it('unresolvable references / missing GitHub client are recorded, never thrown', async () => {
    const a = setup({ getIssue: async () => { throw new Error('x'); } });
    const ra = await a.facts.collect(WS, { ...a.pr, body: 'Fixes #1' }, a.log);
    expect(ra.linkedIssue).toBeNull();
    expect(ra.missing).toContainEqual({ source: 'linked_issue', reason: 'unresolvable' });

    const b = setup({ githubFails: true });
    const rb = await b.facts.collect(WS, { ...b.pr, body: 'Fixes #1' }, b.log);
    expect(rb.missing).toContainEqual({ source: 'linked_issue', reason: 'unresolvable' });
  });

  it('files carry role and churn but no patch field', async () => {
    const { facts, pr, log } = setup();
    const r = await facts.collect(WS, { ...pr, files: [{ path: 'src/a.test.ts', additions: 2, deletions: 0 }] }, log);
    expect(r.files).toEqual([expect.objectContaining({ path: 'src/a.test.ts', role: 'tests', additions: 2, deletions: 0 })]);
    expect(r.files[0]).not.toHaveProperty('patch');
  });
});

describe('parseIssueRefsInOrder (AC-27)', () => {
  const repo = { owner: 'acme', name: 'app' };

  it('returns refs in source order across URL, owner/repo#N and bare #N forms', () => {
    const refs = parseIssueRefsInOrder(
      'first #7, then https://github.com/other/lib/issues/3 and then foo/bar#9',
      repo,
    );
    expect(refs.map((r) => `${r.target.owner}/${r.target.name}#${r.number}`)).toEqual([
      'acme/app#7',
      'other/lib#3',
      'foo/bar#9',
    ]);
  });

  it('resolves bare #N against the PR repo and flags it bare', () => {
    const [ref] = parseIssueRefsInOrder('Fixes #12', repo);
    expect(ref).toEqual({ target: repo, number: 12, bare: true });
    const [full] = parseIssueRefsInOrder('Fixes foo/bar#12', repo);
    expect(full!.bare).toBe(false);
  });

  it('skips PR URLs and de-duplicates (case-insensitively)', () => {
    const refs = parseIssueRefsInOrder(
      'https://github.com/o/r/pull/5 #4 #4 https://github.com/Acme/App/issues/4 https://github.com/o/r/issues/5',
      repo,
    );
    expect(refs.map((r) => `${r.target.owner}/${r.target.name}#${r.number}`)).toEqual(['acme/app#4', 'o/r#5']);
  });

  it('ignores anchors, hex colours in words, and null bodies', () => {
    expect(parseIssueRefsInOrder(null, repo)).toEqual([]);
    expect(parseIssueRefsInOrder(undefined, repo)).toEqual([]);
    expect(parseIssueRefsInOrder('see page#3 and a&#12; entity', repo)).toEqual([]);
  });
});

describe('linked issue stays inside the PR repo', () => {
  it('ignores cross-repo refs and URLs, fetching only same-repo issues (case-insensitive)', async () => {
    const { facts, pr, log, getIssue } = setup();
    const body =
      'see other-org/private-repo#12 and https://github.com/other-org/private-repo/issues/13 then Acme/App#5 and #6';
    const r = await facts.collect(WS, { ...pr, body }, log);
    expect(getIssue.mock.calls.map((c) => [c[0], c[1]])).toEqual([[{ owner: 'Acme', name: 'App' }, 5]]);
    expect(r.linkedIssue).toEqual({ title: 'Issue', body: 'b' });
  });

  it('only cross-repo refs -> no GitHub fetch, no_linked_issue', async () => {
    const { facts, pr, log, getIssue } = setup();
    const r = await facts.collect(WS, { ...pr, body: 'x/y#1 https://github.com/x/y/issues/2' }, log);
    expect(getIssue).not.toHaveBeenCalled();
    expect(r.linkedIssue).toBeNull();
    expect(r.missing).toContainEqual({ source: 'linked_issue', reason: 'no_linked_issue' });
  });

  it('logs only error name and message, not the stringified error', async () => {
    const { facts, pr, log } = setup({
      blast: async () => {
        throw new Error('index exploded');
      },
    });
    await facts.collect(WS, pr, log);
    const ctx = log.warn.mock.calls.find((c) => c[1] === 'brief: blast radius unavailable')![0];
    expect(ctx.err).toEqual({ name: 'Error', message: 'index exploded' });
  });
});
