import { describe, it, expect } from 'vitest';
import type { Finding } from '@devdigest/shared';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';
import { groundFindings } from '../src/platform/grounding.js';
import { CURATED_EVAL_CASES } from '../src/db/seed-eval-cases.js';

describe('curated eval set (Security Reviewer)', () => {
  // Contract: AC-56 needs >=8 cases, >=5 must_find and >=3 must_not_flag, with unique names.
  it('meets the size / kind / uniqueness floor', () => {
    const find = CURATED_EVAL_CASES.filter((c) => c.expectation_kind === 'must_find');
    const clean = CURATED_EVAL_CASES.filter((c) => c.expectation_kind === 'must_not_flag');
    expect(CURATED_EVAL_CASES.length).toBeGreaterThanOrEqual(8);
    expect(find.length).toBeGreaterThanOrEqual(5);
    expect(clean.length).toBeGreaterThanOrEqual(3);
    expect(new Set(CURATED_EVAL_CASES.map((c) => c.name)).size).toBe(CURATED_EVAL_CASES.length);
  });

  // Contract: each diff parses, `file` is the exact parsed path, and the expected range sits
  // inside a parsed hunk and survives groundFindings (same rule as validateExpectation).
  it.each(CURATED_EVAL_CASES.map((c) => [c.name, c] as const))('%s is grounded in its diff', (_n, c) => {
    const diff = parseUnifiedDiff(c.diff);
    expect(diff.files.map((f) => f.path)).toContain(c.file);
    const hunk = diff.files.find((f) => f.path === c.file)!.hunks[0]!;
    expect(c.start_line).toBeGreaterThanOrEqual(1);
    expect(c.end_line).toBeGreaterThanOrEqual(c.start_line);
    expect(hunk.newLineNumbers).toContain(c.start_line);
    expect(hunk.newLineNumbers).toContain(c.end_line);

    const probe: Finding = {
      id: 'probe', severity: 'WARNING', category: 'security', title: 't', file: c.file,
      start_line: c.start_line, end_line: c.end_line, rationale: 'r', confidence: 0.9,
    };
    expect(groundFindings([probe], diff).kept).toHaveLength(1);

    // Contract: a must_not_flag range covers its whole clean hunk.
    if (c.expectation_kind === 'must_not_flag') {
      expect(c.start_line).toBe(hunk.newLineNumbers[0]);
      expect(c.end_line).toBe(hunk.newLineNumbers[hunk.newLineNumbers.length - 1]);
    }
  });

  // Contract: fake secrets only; no live-looking key prefixes.
  it('contains no live-looking key prefixes', () => {
    for (const c of CURATED_EVAL_CASES) expect(c.diff).not.toMatch(/sk_live_|AKIA[0-9A-Z]{16}|ghp_/);
  });
});
