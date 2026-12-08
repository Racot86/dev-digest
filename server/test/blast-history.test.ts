import { describe, it, expect, vi } from 'vitest';
import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { PrHistory } from '@devdigest/shared';
import { buildHistory } from '../src/modules/blast/history.js';
import { createBlastRoutes } from '../src/modules/blast/routes.js';
import { HISTORY_MAX_ITEMS, HISTORY_SCAN_LIMIT } from '../src/modules/blast/constants.js';
import { MockGitHubClient } from '../src/adapters/mocks.js';
import type { Container } from '../src/platform/container.js';

const pr = (number: number) => ({
  number,
  title: `PR ${number}`,
  author: 'ann',
  merged_at: `2026-01-${String(30 - (number % 30)).padStart(2, '0')}T00:00:00Z`,
});

describe('buildHistory (pure)', () => {
  it('keeps only PRs sharing a path, sorted overlap, derived notes, order + cap preserved', () => {
    const out = buildHistory(
      ['b.ts', 'a.ts', 'c.ts', 'd.ts', 'e.ts'],
      [
        { pr: pr(1), files: ['z.ts', 'b.ts', 'a.ts', 'a.ts'] },
        { pr: pr(2), files: ['nope.ts'] },
        { pr: pr(3), files: ['c.ts'] },
        { pr: pr(4), files: ['d.ts'] },
      ],
      2,
    );
    expect(out.map((h) => h.pr_number)).toEqual([1, 3]);
    expect(out[0]).toMatchObject({ files_overlap: ['a.ts', 'b.ts'], notes: '2 of 5 changed files' });
    expect(buildHistory([], [{ pr: pr(1), files: ['a.ts'] }], 5)).toEqual([]);
  });
});

const PR_ID = '11111111-1111-4111-8111-111111111111';
const URL = `/pulls/${PR_ID}/history`;
const inputs = (headSha = 'sha1') => ({
  repo: { owner: 'o', name: 'r' },
  repoId: 'repo-1',
  prNumber: 100,
  headSha,
  changedFiles: ['src/a.ts', 'src/b.ts'],
});

async function appWith(github: () => Promise<unknown>, load: unknown = async () => inputs()) {
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorate('container', {
    db: {},
    github,
    auth: {
      currentUser: async () => ({ id: 'u' }),
      currentWorkspace: async () => ({ id: 'ws' }),
    },
  } as unknown as Container);
  await app.register(createBlastRoutes({ loadHistoryInputs: load as never }));
  return app;
}

describe('GET /pulls/:id/history', () => {
  it('returns overlapping merged PRs, excluding the current PR', async () => {
    const gh = new MockGitHubClient({
      merged: [pr(100), pr(7), pr(6), pr(5)],
      prFiles: { 100: ['src/a.ts'], 7: ['src/a.ts', 'x.ts'], 6: ['other.ts'], 5: ['src/b.ts', 'src/a.ts'] },
    });
    const app = await appWith(async () => gh);
    const res = await app.inject({ method: 'GET', url: URL });
    expect(res.statusCode).toBe(200);
    const body = PrHistory.parse(res.json());
    expect(body.history.map((h) => h.pr_number)).toEqual([7, 5]);
    expect(body.history[1]).toMatchObject({ files_overlap: ['src/a.ts', 'src/b.ts'], notes: '2 of 2 changed files' });
    await app.close();
  });

  it('scans at most HISTORY_SCAN_LIMIT PRs and returns at most HISTORY_MAX_ITEMS', async () => {
    const merged = Array.from({ length: 40 }, (_, i) => pr(i + 1));
    const gh = new MockGitHubClient({
      merged,
      prFiles: Object.fromEntries(merged.map((m) => [m.number, ['src/a.ts']])),
    });
    const filesSpy = vi.spyOn(gh, 'listPullRequestFiles');
    const app = await appWith(async () => gh);
    const body = PrHistory.parse((await app.inject({ method: 'GET', url: URL })).json());
    expect(body.history).toHaveLength(HISTORY_MAX_ITEMS);
    expect(filesSpy).toHaveBeenCalledTimes(HISTORY_SCAN_LIMIT);
    await app.close();
  });

  it('caches per (repo, head sha): second call does not refetch; new sha does', async () => {
    const gh = new MockGitHubClient({ merged: [pr(7)], prFiles: { 7: ['src/a.ts'] } });
    const listSpy = vi.spyOn(gh, 'listMergedPullRequests');
    let sha = 'sha1';
    const app = await appWith(async () => gh, async () => inputs(sha));
    await app.inject({ method: 'GET', url: URL });
    await app.inject({ method: 'GET', url: URL });
    expect(listSpy).toHaveBeenCalledTimes(1);
    sha = 'sha2';
    await app.inject({ method: 'GET', url: URL });
    expect(listSpy).toHaveBeenCalledTimes(2);
    await app.close();
  });

  it('GitHub error or missing token -> empty history, never a 500, and errors are not cached', async () => {
    const gh = new MockGitHubClient();
    vi.spyOn(gh, 'listMergedPullRequests').mockRejectedValueOnce(new Error('boom'));
    const app = await appWith(async () => gh);
    const first = await app.inject({ method: 'GET', url: URL });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ history: [] });
    const second = await app.inject({ method: 'GET', url: URL });
    expect(second.json()).toEqual({ history: [] });
    await app.close();

    const noToken = await appWith(async () => {
      throw new Error('GITHUB_TOKEN is not configured');
    });
    const res = await noToken.inject({ method: 'GET', url: URL });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ history: [] });
    await noToken.close();
  });

  it('404s for an unknown PR', async () => {
    const app = await appWith(async () => new MockGitHubClient(), async () => null);
    expect((await app.inject({ method: 'GET', url: URL })).statusCode).toBe(404);
    await app.close();
  });
});
