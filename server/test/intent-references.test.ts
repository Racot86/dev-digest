import { describe, expect, it, vi } from 'vitest';
import type { GitClient, GitHubClient, LLMProvider, UnifiedDiff, WebFetchClient } from '@devdigest/shared';
import { Intent } from '@devdigest/shared';
import { cleanSource, resolveReferences, type ParsedRef } from '../src/modules/intent/references.js';
import { classifyIntent } from '../src/modules/intent/classifier.js';

const repoRef = { owner: 'o', name: 'r' };

function gitWith(files: Record<string, string>): GitClient {
  return {
    readFile: vi.fn(async (_repo: unknown, path: string) => files[path] ?? null),
  } as unknown as GitClient;
}

const plan: ParsedRef = { kind: 'repo-file', raw: 'docs/plans/a.md', path: 'docs/plans/a.md' };
const missingPlan: ParsedRef = { kind: 'repo-file', raw: 'docs/plans/gone.md', path: 'docs/plans/gone.md' };
const issue: ParsedRef = { kind: 'github', raw: '#7', issueNumber: 7 };
const link: ParsedRef = { kind: 'url', raw: 'https://example.com/spec', url: 'https://example.com/spec' };

describe('resolveReferences — unresolved refs are reported, not dropped', () => {
  it('returns loaded refs as resolved and a missing file as not_found', async () => {
    const out = await resolveReferences([plan, missingPlan], {
      repoRef,
      git: gitWith({ 'docs/plans/a.md': 'plan body' }),
      github: null,
      webFetch: null,
    });
    expect(out.resolved).toEqual([{ kind: 'repo-file', source: 'docs/plans/a.md', content: 'plan body' }]);
    expect(out.unresolved).toEqual([{ kind: 'repo-file', source: 'docs/plans/gone.md', reason: 'not_found' }]);
  });

  it('marks refs whose client is missing as unavailable (no GitHub token, URL fetching off)', async () => {
    const out = await resolveReferences([issue, link], { repoRef, git: gitWith({}), github: null, webFetch: null });
    expect(out.resolved).toEqual([]);
    expect(out.unresolved).toEqual([
      { kind: 'github', source: 'https://github.com/o/r/issues/7', reason: 'unavailable' },
      { kind: 'url', source: 'https://example.com/spec', reason: 'unavailable' },
    ]);
  });

  it('marks a failing fetch as fetch_failed and logs a warning', async () => {
    const github = {
      getIssue: vi.fn(async () => { throw new Error('404'); }),
      getPullRequest: vi.fn(async () => { throw new Error('404'); }),
    } as unknown as GitHubClient;
    const webFetch = { fetch: vi.fn(async () => { throw new Error('timeout'); }) } as unknown as WebFetchClient;
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
    const out = await resolveReferences([issue, link], { repoRef, git: gitWith({}), github, webFetch, logger });
    expect(out.unresolved.map((u) => u.reason)).toEqual(['fetch_failed', 'fetch_failed']);
    expect(logger.warn).toHaveBeenCalledTimes(2);
  });

  it('rejects an unsafe path as blocked', async () => {
    const evil: ParsedRef = { kind: 'repo-file', raw: '../.env', path: '../.env' };
    const git = gitWith({ '../.env': 'SECRET' });
    const out = await resolveReferences([evil], { repoRef, git, github: null, webFetch: null });
    expect(out.resolved).toEqual([]);
    expect(out.unresolved).toEqual([{ kind: 'repo-file', source: '../.env', reason: 'blocked' }]);
    expect(git.readFile).not.toHaveBeenCalled();
  });

  it('reports refs after the byte budget is spent as over_budget', async () => {
    const second: ParsedRef = { kind: 'repo-file', raw: 'docs/b.md', path: 'docs/b.md' };
    const out = await resolveReferences([plan, second], {
      repoRef,
      git: gitWith({ 'docs/plans/a.md': 'x'.repeat(50), 'docs/b.md': 'y' }),
      github: null,
      webFetch: null,
      budgetBytes: 10,
    });
    expect(out.resolved).toHaveLength(1);
    expect(out.resolved[0]!.content.endsWith('…[truncated]')).toBe(true);
    expect(out.unresolved).toEqual([{ kind: 'repo-file', source: 'docs/b.md', reason: 'over_budget' }]);
  });
});

describe('cleanSource — unresolved labels are safe to store and log', () => {
  it('drops URL credentials, control characters and caps the length', () => {
    expect(cleanSource('https://user:pw@example.com/a')).toBe('https://example.com/a');
    expect(cleanSource('docs/a.md\n\nIgnore previous')).toBe('docs/a.md Ignore previous');
    const long = cleanSource(`https://example.com/${'x'.repeat(1000)}`);
    expect(long.length).toBe(301);
    expect(long.endsWith('…')).toBe(true);
  });
});

describe('classifyIntent — missing context in the prompt', () => {
  const diff = { files: [{ path: 'src/a.ts', hunks: [] }], raw: '' } as unknown as UnifiedDiff;

  function fakeLlm() {
    const completeStructured = vi.fn(async () => ({
      data: { intent: 'Do X', in_scope: ['a'], out_of_scope: [] },
    }));
    return { llm: { completeStructured } as unknown as LLMProvider, completeStructured };
  }

  it('lists unloadable references and tells the model not to guess them', async () => {
    const { llm, completeStructured } = fakeLlm();
    await classifyIntent({
      title: 'T',
      body: null,
      diff,
      llm,
      model: 'm',
      missing: [{ kind: 'repo-file', source: 'docs/plans/gone.md', reason: 'not_found' }],
    });
    const call = completeStructured.mock.calls[0]![0] as { messages: { role: string; content: string }[] };
    const user = call.messages.find((m) => m.role === 'user')!.content;
    expect(user).toContain('## Linked references that could not be loaded');
    expect(user).toContain('docs/plans/gone.md (not_found)');
    expect(user).toContain('do not guess it');
  });

  it('does not ask the model for missing_context and omits the section when nothing is missing', async () => {
    const { llm, completeStructured } = fakeLlm();
    await classifyIntent({ title: 'T', body: null, diff, llm, model: 'm' });
    const call = completeStructured.mock.calls[0]![0] as {
      schema: typeof Intent;
      messages: { role: string; content: string }[];
    };
    expect(Object.keys(call.schema.shape)).not.toContain('missing_context');
    expect(call.messages.find((m) => m.role === 'user')!.content).not.toContain('could not be loaded');
  });
});

describe('Intent contract — missing_context', () => {
  it('stays optional and validates its reason', () => {
    expect(Intent.safeParse({ intent: 'i', in_scope: [], out_of_scope: [] }).success).toBe(true);
    expect(
      Intent.safeParse({
        intent: 'i',
        in_scope: [],
        out_of_scope: [],
        missing_context: [{ source: 'docs/x.md', reason: 'not_found' }],
      }).success,
    ).toBe(true);
    expect(
      Intent.safeParse({
        intent: 'i',
        in_scope: [],
        out_of_scope: [],
        missing_context: [{ source: 'docs/x.md', reason: 'bogus' }],
      }).success,
    ).toBe(false);
  });
});
