import { describe, expect, it } from 'vitest';
import { sumCostByPr } from '../src/modules/pulls/aggregates.js';
import { pickLatestReviews } from '../src/modules/_shared/latest-reviews.js';

const at = (iso: string) => new Date(iso);

describe('pickLatestReviews', () => {
  it('keeps the newest review of each agent, so a re-run replaces its own result', () => {
    const { prByReviewId, latestByPr } = pickLatestReviews([
      { id: 'old-a', prId: 'pr1', agentId: 'a', score: 40, createdAt: at('2026-11-20T10:00:00Z') },
      { id: 'new-a', prId: 'pr1', agentId: 'a', score: 70, createdAt: at('2026-11-21T10:00:00Z') },
      { id: 'only-b', prId: 'pr1', agentId: 'b', score: 55, createdAt: at('2026-11-19T10:00:00Z') },
    ]);
    expect([...prByReviewId.keys()].sort()).toEqual(['new-a', 'only-b']);
    expect(latestByPr.get('pr1')).toEqual({ score: 70 });
  });

  it('does not depend on the order of the input rows', () => {
    const { prByReviewId } = pickLatestReviews([
      { id: 'new-a', prId: 'pr1', agentId: 'a', score: 70, createdAt: at('2026-11-21T10:00:00Z') },
      { id: 'old-a', prId: 'pr1', agentId: 'a', score: 40, createdAt: at('2026-11-20T10:00:00Z') },
    ]);
    expect([...prByReviewId.keys()]).toEqual(['new-a']);
  });

  it('resolves a same-millisecond tie the same way in either input order', () => {
    const a = { id: 'aaa', prId: 'pr1', agentId: 'x', score: 10, createdAt: at('2026-11-20T10:00:00Z') };
    const b = { id: 'bbb', prId: 'pr1', agentId: 'y', score: 90, createdAt: at('2026-11-20T10:00:00Z') };
    expect(pickLatestReviews([a, b]).latestByPr.get('pr1')).toEqual({ score: 90 });
    expect(pickLatestReviews([b, a]).latestByPr.get('pr1')).toEqual({ score: 90 });
  });

  it('groups reviews stored without an agent together per PR', () => {
    const { prByReviewId } = pickLatestReviews([
      { id: 'n1', prId: 'pr1', agentId: null, score: 1, createdAt: at('2026-11-20T10:00:00Z') },
      { id: 'n2', prId: 'pr1', agentId: null, score: 2, createdAt: at('2026-11-21T10:00:00Z') },
    ]);
    expect([...prByReviewId.keys()]).toEqual(['n2']);
  });

  it('keeps PRs apart even when the same agent reviewed both', () => {
    const { prByReviewId, latestByPr } = pickLatestReviews([
      { id: 'r1', prId: 'pr1', agentId: 'a', score: 10, createdAt: at('2026-11-20T10:00:00Z') },
      { id: 'r2', prId: 'pr2', agentId: 'a', score: 90, createdAt: at('2026-11-20T11:00:00Z') },
    ]);
    expect(prByReviewId.get('r1')).toBe('pr1');
    expect(prByReviewId.get('r2')).toBe('pr2');
    expect(latestByPr.get('pr2')).toEqual({ score: 90 });
  });
});

describe('sumCostByPr', () => {
  it('sums every priced run of a PR, re-runs included', () => {
    const cost = sumCostByPr([
      { prId: 'pr1', costUsd: 0.01 },
      { prId: 'pr1', costUsd: 0.02 },
      { prId: 'pr2', costUsd: 0.5 },
    ]);
    expect(cost.get('pr1')).toBeCloseTo(0.03);
    expect(cost.get('pr2')).toBe(0.5);
  });

  it('leaves a PR without any priced run out, and keeps a real zero', () => {
    const cost = sumCostByPr([
      { prId: 'pr1', costUsd: null },
      { prId: 'pr2', costUsd: 0 },
      { prId: null, costUsd: 1 },
    ]);
    expect(cost.has('pr1')).toBe(false);
    expect(cost.get('pr2')).toBe(0);
    expect(cost.size).toBe(1);
  });
});
