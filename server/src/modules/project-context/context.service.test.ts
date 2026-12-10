/**
 * Unit tests for ContextService — the cached document index + reindex.
 *
 * Fakes only: repo repository, discovery function, agents repo, container.
 * Fixed clock so `refreshed_at` is deterministic. No DB, no FS walk.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import os from 'node:os';
import { ContextService } from './context.service.js';
import { NotFoundError } from '../../platform/errors.js';
import type { Container } from '../../platform/container.js';
import type { DiscoveryResult } from './discovery.js';

const WS_A = 'ws-a';
const WS_B = 'ws-b';
const REPO = 'repo-1';

function makeService(opts: { agentPaths?: string[]; rootsEnv?: string } = {}) {
  // The OS tmp dir exists, so the clone-availability stat succeeds.
  const repos = new Map<string, { clonePath: string | null }>([
    [`${WS_A}:${REPO}`, { clonePath: os.tmpdir() }],
    [`${WS_B}:${REPO}`, { clonePath: os.tmpdir() }],
  ]);
  const repoRepo = { getById: vi.fn(async (ws: string, id: string) => repos.get(`${ws}:${id}`) ?? null) };
  const discover = vi.fn(
    async (cloneRoot: string | null, ..._rest: unknown[]): Promise<DiscoveryResult> => ({
      // like the real discovery: no clone root → empty index, clone_available false
      documents: cloneRoot ? [{ path: 'docs/a.md', bucket: 'docs', kind: 'doc', estimated_tokens: 5 }] : [],
      summary: {
        document_count: 1,
        total_estimated_tokens: 5,
        refreshed_at: new Date().toISOString(),
        clone_available: cloneRoot !== null,
      },
    }),
  );
  const container = {
    config: { projectContextRoots: opts.rootsEnv },
    tokenizer: { count: () => 0 },
    agentsRepo: { list: vi.fn(async () => [{ attachedDocPaths: opts.agentPaths ?? [] }]) },
  } as unknown as Container;
  const service = new ContextService(container, { repoRepo: repoRepo as never, discover: discover as never });
  return { service, discover, repoRepo, repos };
}

describe('ContextService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('list twice runs discovery once and serves the cached index', async () => {
    const { service, discover } = makeService();

    const first = await service.list(WS_A, REPO);
    const second = await service.list(WS_A, REPO);

    // discovery ran a single time
    expect(discover).toHaveBeenCalledTimes(1);
    // both calls return the same index
    expect(second.summary.refreshed_at).toBe(first.summary.refreshed_at);
  });

  it('reindex drops the cache and rebuilds with a new refreshed_at', async () => {
    const { service, discover } = makeService();
    const first = await service.list(WS_A, REPO);

    vi.setSystemTime(new Date('2026-01-01T00:05:00.000Z'));
    const fresh = await service.reindex(WS_A, REPO);
    const after = await service.list(WS_A, REPO);

    // discovery ran again for the reindex only
    expect(discover).toHaveBeenCalledTimes(2);
    // refreshed_at moved to the fixed new clock value
    expect(first.summary.refreshed_at).toBe('2026-01-01T00:00:00.000Z');
    expect(fresh.summary.refreshed_at).toBe('2026-01-01T00:05:00.000Z');
    // the rebuilt entry is now the cached one
    expect(after.summary.refreshed_at).toBe('2026-01-01T00:05:00.000Z');
  });

  it('keeps separate cache entries per workspace', async () => {
    const { service, discover } = makeService();

    await service.list(WS_A, REPO);
    await service.list(WS_B, REPO);

    // a different workspace never reuses another workspace's entry
    expect(discover).toHaveBeenCalledTimes(2);
  });

  it('throws NotFound for a repo outside the workspace even when another workspace cached it', async () => {
    const { service } = makeService();
    await service.list(WS_A, REPO);

    // tenancy check runs before the cache lookup
    await expect(service.list('ws-other', REPO)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.reindex('ws-other', REPO)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('recomputes used_by_agents on every list without re-running discovery', async () => {
    const { service, discover } = makeService({ agentPaths: ['docs/a.md'] });

    const list = await service.list(WS_A, REPO);

    // one agent references docs/a.md
    expect(list.documents[0]?.used_by_agents).toBe(1);
    expect(discover).toHaveBeenCalledTimes(1);
  });

  it('passes roots parsed from config to discovery', async () => {
    const { service, discover } = makeService({ rootsEnv: ' handbook, ,specs' });

    await service.list(WS_A, REPO);

    // third argument is the parsed roots list
    expect(discover.mock.calls[0]?.[2]).toEqual(['handbook', 'specs']);
  });

  it('does not cache a "no clone" index, and rebuilds when the clone path changes', async () => {
    const { service, discover, repos } = makeService();
    repos.set(`${WS_A}:${REPO}`, { clonePath: null });

    const before = await service.list(WS_A, REPO);
    // no clone yet → empty index
    expect(before.summary.clone_available).toBe(false);
    expect(discover).toHaveBeenCalledTimes(1);

    // the first sync lands: the next list sees the clone without a manual reindex
    repos.set(`${WS_A}:${REPO}`, { clonePath: os.tmpdir() });
    const synced = await service.list(WS_A, REPO);
    expect(synced.summary.clone_available).toBe(true);
    expect(discover).toHaveBeenCalledTimes(2);

    // the repo is re-cloned elsewhere: the stale index for the old path is not served
    repos.set(`${WS_A}:${REPO}`, { clonePath: process.cwd() });
    await service.list(WS_A, REPO);
    expect(discover).toHaveBeenCalledTimes(3);
  });
});
