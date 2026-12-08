import type { CaseReviewOutput, CaseScore, FrozenCase, ScoredCase, AggregatedRun } from './types.js';

/**
 * Pure eval scoring. No LLM / provider / DB imports (type-only imports from ./types.js).
 * Precision is a labelled-location proxy: only locations with ground truth are judged.
 */

/** Forward slashes, strip leading `./` and `/`. Case-sensitive. */
export function normalizePath(p: string): string {
  let s = p.replace(/\\/g, '/');
  for (;;) {
    if (s.startsWith('./')) s = s.slice(2);
    else if (s.startsWith('/')) s = s.slice(1);
    else break;
  }
  return s;
}

const ALIAS_RE = /^[ab]\//;
const stripAlias = (p: string): string => p.replace(ALIAS_RE, '');

/**
 * Resolve a cited path against the case's parsed file set: exact (normalized) match first,
 * else a `a/` / `b/` alias that resolves to exactly one file; ambiguous or unknown -> null.
 */
export function resolveCitedPath(cited: string, parsedFiles: readonly string[]): string | null {
  const c = normalizePath(cited);
  const files = parsedFiles.map(normalizePath);
  if (files.includes(c)) return c;
  if (!ALIAS_RE.test(c)) return null;
  const stripped = stripAlias(c);
  const candidates = new Set(files.filter((f) => f === stripped || stripAlias(f) === stripped));
  if (candidates.size !== 1) return null;
  return [...candidates][0]!;
}

export interface LineRange {
  start: number;
  end: number;
}

/** Inclusive ranges, reversed ranges are normalized; adjacent ranges do not overlap. */
export function rangesOverlap(a: LineRange, b: LineRange): boolean {
  const aS = Math.min(a.start, a.end);
  const aE = Math.max(a.start, a.end);
  const bS = Math.min(b.start, b.end);
  const bE = Math.max(b.start, b.end);
  return aS <= bE && bS <= aE;
}

export function scoreCase(
  frozen: FrozenCase,
  output: Pick<CaseReviewOutput, 'kept' | 'dropped'>,
): CaseScore {
  const files = frozen.input.files.map((f) => f.path);
  const expectedFile = resolveCitedPath(frozen.file, files) ?? normalizePath(frozen.file);
  const expectedRange = { start: frozen.start_line, end: frozen.end_line };

  const hits = output.kept.filter((f) => {
    const path = resolveCitedPath(f.file, files);
    return (
      path !== null &&
      path === expectedFile &&
      rangesOverlap({ start: f.start_line, end: f.end_line }, expectedRange)
    );
  });
  const hitIds = new Set(hits.map((f) => f.id));
  const unlabelledCount = output.kept.filter((f) => !hitIds.has(f.id)).length;
  const citationValidCount = output.kept.length;
  const citationInvalidCount = output.dropped.length;

  if (frozen.expectation_kind === 'must_find') {
    const matched = hits.length > 0;
    return {
      matched,
      matchedFindingIds: hits.map((f) => f.id),
      falsePositiveCount: 0,
      duplicateCount: Math.max(0, hits.length - 1),
      unlabelledCount,
      citationValidCount,
      citationInvalidCount,
      passed: matched,
    };
  }
  return {
    matched: false,
    matchedFindingIds: hits.map((f) => f.id),
    falsePositiveCount: hits.length,
    duplicateCount: 0,
    unlabelledCount,
    citationValidCount,
    citationInvalidCount,
    passed: hits.length === 0,
  };
}

const ratio = (n: number, d: number): number | null => (d === 0 ? null : n / d);

/** Cost is null when ANY case cost is unknown (errored cases included); never a partial sum. */
function sumCost(cases: ScoredCase[]): number | null {
  let total = 0;
  for (const c of cases) {
    if (c.costUsd === null || c.costUsd === undefined) return null;
    total += c.costUsd;
  }
  return total;
}

export function aggregateRun(cases: ScoredCase[]): AggregatedRun {
  const scored = cases.filter((c) => !c.errored && c.score !== null);
  const errored = cases.filter((c) => c.errored);
  const costUsd = sumCost(cases);

  let mustFindScored = 0;
  let tp = 0;
  let fp = 0;
  let unlabelled = 0;
  let duplicates = 0;
  let valid = 0;
  let invalid = 0;
  let passed = 0;
  for (const c of scored) {
    const s = c.score!;
    if (c.expectationKind === 'must_find') {
      mustFindScored += 1;
      if (s.matched) tp += 1;
    }
    fp += s.falsePositiveCount;
    unlabelled += s.unlabelledCount;
    duplicates += s.duplicateCount;
    valid += s.citationValidCount;
    invalid += s.citationInvalidCount;
    if (s.passed) passed += 1;
  }

  const counts = {
    invalid_citation_count: invalid,
    true_positives: tp,
    false_positives: fp,
    unlabelled_findings: unlabelled,
    duplicate_findings: duplicates,
    cases_passed: passed,
    cases_total: cases.length,
    cases_errored: errored.length,
  };

  if (cases.length > 0 && scored.length === 0) {
    return {
      status: 'failed',
      metrics: { recall: null, precision: null, grounding_pass_rate: null, ...counts },
      costUsd,
      error: errored.find((c) => c.error)?.error ?? 'all cases errored',
    };
  }

  return {
    status: 'done',
    metrics: {
      recall: ratio(tp, mustFindScored),
      precision: ratio(tp, tp + fp),
      grounding_pass_rate: ratio(valid, valid + invalid),
      ...counts,
    },
    costUsd,
    error: null,
  };
}
