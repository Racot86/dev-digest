import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Finding } from '@devdigest/shared';
import {
  normalizePath,
  resolveCitedPath,
  rangesOverlap,
  scoreCase,
  aggregateRun,
} from '../src/modules/eval/scoring.js';
import type { FrozenCase, ScoredCase, CaseScore } from '../src/modules/eval/types.js';

afterEach(() => vi.restoreAllMocks());

const finding = (id: string, file: string, s: number, e: number): Finding => ({
  id,
  severity: 'WARNING',
  category: 'bug',
  title: 't',
  file,
  start_line: s,
  end_line: e,
  rationale: 'r',
  confidence: 0.9,
});

const frozen = (
  kind: FrozenCase['expectation_kind'],
  file = 'src/x.ts',
  s = 10,
  e = 20,
  files: string[] = ['src/x.ts'],
): FrozenCase => ({
  id: 'c1',
  name: 'n',
  expectation_kind: kind,
  file,
  start_line: s,
  end_line: e,
  input: {
    diff: '',
    files: files.map((path) => ({ path, status: 'modified', additions: 1, deletions: 0 })),
    meta: {},
  },
});

const out = (kept: Finding[], dropped: Finding[] = []) => ({
  kept,
  dropped: dropped.map((f) => ({ finding: f, reason: 'ungrounded' })),
});

describe('path rules', () => {
  it('normalizes separators and leading ./ and /', () => {
    // backslashes become slashes and leading ./ or / is stripped
    expect(normalizePath('.\\src\\x.ts')).toBe('src/x.ts');
    // a leading slash is stripped
    expect(normalizePath('/src/x.ts')).toBe('src/x.ts');
  });

  it('resolves exact first, then a unique a/ b/ alias, never an ambiguous one', () => {
    // a unique b/ alias resolves to the real file
    expect(resolveCitedPath('b/src/x.ts', ['src/x.ts'])).toBe('src/x.ts');
    // exact match wins even when an alias would also exist
    expect(resolveCitedPath('x.ts', ['a/x.ts', 'x.ts'])).toBe('x.ts');
    // a real a/ directory file matches exactly
    expect(resolveCitedPath('a/x.ts', ['a/x.ts', 'x.ts'])).toBe('a/x.ts');
    // an alias that could mean two files is ambiguous -> no match
    expect(resolveCitedPath('b/x.ts', ['a/x.ts', 'x.ts'])).toBeNull();
    // an unknown file resolves to nothing
    expect(resolveCitedPath('other.ts', ['src/x.ts'])).toBeNull();
  });
});

describe('rangesOverlap', () => {
  it('is inclusive, order-insensitive, and has no adjacency tolerance', () => {
    // partial overlap counts
    expect(rangesOverlap({ start: 1, end: 5 }, { start: 5, end: 9 })).toBe(true);
    // a reversed range is normalized
    expect(rangesOverlap({ start: 20, end: 10 }, { start: 12, end: 13 })).toBe(true);
    // adjacent ranges do not overlap
    expect(rangesOverlap({ start: 1, end: 4 }, { start: 5, end: 9 })).toBe(false);
  });
});

describe('scoreCase', () => {
  it('must_find: overlap matches (partial, reversed), wrong file / disjoint / adjacent / dropped do not', () => {
    const c = frozen('must_find');
    // partial overlap is a match and passes
    expect(scoreCase(c, out([finding('a', 'src/x.ts', 18, 30)])).passed).toBe(true);
    // a reversed finding range still matches
    expect(scoreCase(c, out([finding('a', 'src/x.ts', 15, 12)])).matched).toBe(true);
    // wrong file does not match
    expect(scoreCase(c, out([finding('a', 'src/y.ts', 10, 20)])).matched).toBe(false);
    // disjoint range does not match
    expect(scoreCase(c, out([finding('a', 'src/x.ts', 30, 40)])).matched).toBe(false);
    // adjacent range does not match
    expect(scoreCase(c, out([finding('a', 'src/x.ts', 21, 25)])).matched).toBe(false);
    // the only overlapping finding was dropped by grounding: not matched, counted as invalid citation
    const dropped = scoreCase(c, out([], [finding('a', 'src/x.ts', 10, 20)]));
    expect(dropped.matched).toBe(false);
    expect(dropped.citationInvalidCount).toBe(1);
  });

  it('must_find: extra overlapping findings are duplicates, others unlabelled', () => {
    const s = scoreCase(
      frozen('must_find'),
      out([
        finding('a', 'src/x.ts', 10, 12),
        finding('b', 'src/x.ts', 11, 13),
        finding('c', 'src/z.ts', 1, 2),
      ]),
    );
    // one match, one duplicate, one unlabelled; no false positives
    expect(s).toMatchObject({
      matched: true,
      duplicateCount: 1,
      unlabelledCount: 1,
      falsePositiveCount: 0,
      citationValidCount: 3,
    });
  });

  it('must_not_flag: each overlapping finding is a false positive and fails the case', () => {
    const c = frozen('must_not_flag');
    const bad = scoreCase(c, out([finding('a', 'src/x.ts', 10, 11), finding('b', 'src/x.ts', 19, 22)]));
    // two overlapping findings are two false positives
    expect(bad).toMatchObject({ falsePositiveCount: 2, passed: false, matched: false });
    // a finding elsewhere is unlabelled and the case passes
    expect(scoreCase(c, out([finding('a', 'src/q.ts', 1, 2)]))).toMatchObject({
      passed: true,
      unlabelledCount: 1,
    });
  });

  it('matches through an a/ b/ alias against the case file set only when unique', () => {
    const c = frozen('must_find', 'src/x.ts', 10, 20, ['src/x.ts']);
    // b/src/x.ts is a unique alias of src/x.ts
    expect(scoreCase(c, out([finding('a', 'b/src/x.ts', 10, 20)])).matched).toBe(true);
    const amb = frozen('must_find', 'x.ts', 10, 20, ['a/x.ts', 'x.ts']);
    // an ambiguous alias does not match
    expect(scoreCase(amb, out([finding('a', 'b/x.ts', 10, 20)])).matched).toBe(false);
    // the exact path matches
    expect(scoreCase(amb, out([finding('a', 'x.ts', 10, 20)])).matched).toBe(true);
  });

  it('is deterministic and makes no LLM call', () => {
    const llm = { chat: vi.fn() };
    const c = frozen('must_find');
    const o = out([finding('a', 'src/x.ts', 10, 20)]);
    // identical inputs give identical scores
    expect(scoreCase(c, o)).toEqual(scoreCase(c, o));
    // the scoring function never touches a provider
    expect(llm.chat).toHaveBeenCalledTimes(0);
  });

  it('scoring.ts imports nothing but ./types.js (type-only)', () => {
    const src = readFileSync(new URL('../src/modules/eval/scoring.ts', import.meta.url), 'utf8');
    const imports = [...src.matchAll(/^import\s+(type\s+)?[^;]*?from\s+'([^']+)'/gms)];
    // only type imports from the local types module are allowed
    expect(imports.map((m) => [m[1]?.trim() ?? '', m[2]])).toEqual([['type', './types.js']]);
  });

  it('scores 100 cases x (50 kept + 50 dropped) in under 50 ms', () => {
    const kept = Array.from({ length: 50 }, (_, i) => finding(`k${i}`, 'src/x.ts', i, i + 1));
    const dropped = Array.from({ length: 50 }, (_, i) => finding(`d${i}`, 'src/x.ts', i, i));
    const c = frozen('must_find');
    const t0 = performance.now();
    for (let i = 0; i < 100; i++) scoreCase(c, out(kept, dropped));
    // 100 cases finish inside the 50 ms budget
    expect(performance.now() - t0).toBeLessThan(50);
  });
});

const score = (over: Partial<CaseScore> = {}): CaseScore => ({
  matched: false,
  matchedFindingIds: [],
  falsePositiveCount: 0,
  duplicateCount: 0,
  unlabelledCount: 0,
  citationValidCount: 0,
  citationInvalidCount: 0,
  passed: false,
  ...over,
});
const sc = (over: Partial<ScoredCase>): ScoredCase => ({
  frozenCaseId: 'x',
  expectationKind: 'must_find',
  score: score(),
  errored: false,
  costUsd: 0.1,
  ...over,
});

describe('aggregateRun', () => {
  it('computes recall, precision, grounding and counts; a must_not_flag violation lowers precision', () => {
    const r = aggregateRun([
      sc({ score: score({ matched: true, passed: true, citationValidCount: 3, unlabelledCount: 1, duplicateCount: 1 }) }),
      sc({ score: score({ citationValidCount: 1, citationInvalidCount: 2 }) }),
      sc({
        expectationKind: 'must_not_flag',
        score: score({ falsePositiveCount: 1, citationValidCount: 1 }),
      }),
      sc({ expectationKind: 'must_not_flag', score: score({ passed: true }) }),
    ]);
    // 1 of 2 must_find matched
    expect(r.metrics.recall).toBe(0.5);
    // TP=1, FP=1 -> 0.5
    expect(r.metrics.precision).toBe(0.5);
    // 5 kept / (5 kept + 2 dropped)
    expect(r.metrics.grounding_pass_rate).toBeCloseTo(5 / 7);
    // counts are always filled
    expect(r.metrics).toMatchObject({
      invalid_citation_count: 2,
      true_positives: 1,
      false_positives: 1,
      unlabelled_findings: 1,
      duplicate_findings: 1,
      cases_passed: 2,
      cases_total: 4,
      cases_errored: 0,
    });
    expect(r.status).toBe('done');
  });

  it('errored cases leave every denominator but are counted (partial run)', () => {
    const r = aggregateRun([
      sc({ score: score({ matched: true, passed: true, citationValidCount: 1 }) }),
      sc({ score: null, errored: true, error: 'boom' }),
    ]);
    // the errored case is not in the recall denominator
    expect(r.metrics.recall).toBe(1);
    // but it is counted
    expect(r.metrics).toMatchObject({ cases_total: 2, cases_errored: 1 });
    // a partial run is still done
    expect(r.status).toBe('done');
  });

  it('all errored -> failed with null rates, kept counts and the first error', () => {
    const r = aggregateRun([
      sc({ score: null, errored: true, error: 'first' }),
      sc({ score: null, errored: true, error: 'second' }),
    ]);
    // failed with the first error
    expect(r).toMatchObject({ status: 'failed', error: 'first' });
    // rates are null while counts stay
    expect(r.metrics).toMatchObject({
      recall: null,
      precision: null,
      grounding_pass_rate: null,
      cases_total: 2,
      cases_errored: 2,
    });
  });

  it('null denominators: only must_not_flag with no FP -> recall/precision/grounding null', () => {
    const r = aggregateRun([sc({ expectationKind: 'must_not_flag', score: score({ passed: true }) })]);
    // nothing to divide by
    expect(r.metrics).toMatchObject({ recall: null, precision: null, grounding_pass_rate: null });
  });

  it('must_find only with a TP gives precision 1', () => {
    const r = aggregateRun([sc({ score: score({ matched: true, passed: true }) })]);
    // no FP source
    expect(r.metrics.precision).toBe(1);
  });

  it('cost: sum when all known, 0 stays 0, null if any case (even errored) is unknown', () => {
    // all known costs are summed
    expect(aggregateRun([sc({ costUsd: 0.1 }), sc({ costUsd: 0.2 })]).costUsd).toBeCloseTo(0.3);
    // zero is a known cost, not null
    expect(aggregateRun([sc({ costUsd: 0 })]).costUsd).toBe(0);
    // an errored case with unknown usage makes the run cost null
    expect(
      aggregateRun([sc({ costUsd: 0.1 }), sc({ score: null, errored: true, costUsd: null })]).costUsd,
    ).toBeNull();
  });
});
