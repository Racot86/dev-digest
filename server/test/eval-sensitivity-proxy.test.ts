// Covers: the model-free "sensitivity proxy" (AC-60f): a scripted provider emitting good / noisy /
// empty outputs over the curated Security Reviewer cases, through the real reviewPullRequest
// (prompt assembly + grounding) and the real scorer. The labels say what is measured: precision
// here is a labelled-location proxy, not a full precision.
//   - good output: recall 1, precision 1
//   - noisy output (a finding on every clean hunk): precision drops by >= 10 pp, recall unchanged
//   - empty output: recall drops to 0 (>= 10 pp), precision undefined
import { describe, it, expect } from 'vitest';
import { reviewPullRequest } from '@devdigest/reviewer-core';
import { CURATED_EVAL_CASES } from '../src/db/seed-eval-cases.js';
import { parseCaseDiff } from '../src/modules/eval/case-input.js';
import { EVAL_TASK_TEXT } from '../src/modules/eval/constants.js';
import { aggregateRun, scoreCase } from '../src/modules/eval/scoring.js';
import type { FrozenCase, ScoredCase } from '../src/modules/eval/types.js';
import { ScriptedLLM, finding } from './helpers/eval-fakes.js';

type Mode = 'good' | 'noisy' | 'empty';

/** Runs every curated case through the real engine and returns the aggregated run metrics. */
async function runSuite(mode: Mode) {
  const cases = CURATED_EVAL_CASES;
  const llm = new ScriptedLLM({
    respond: (i) => {
      const c = cases[i]!;
      const hit = [finding(`f${i}`, c.file, c.start_line, c.end_line, { category: 'security' })];
      if (mode === 'empty') return { findings: [] };
      if (mode === 'good') return { findings: c.expectation_kind === 'must_find' ? hit : [] };
      // noisy: flags everything, including the clean hunks
      return { findings: hit };
    },
  });
  const scored: ScoredCase[] = [];
  for (const c of cases) {
    const outcome = await reviewPullRequest({
      systemPrompt: 'proxy prompt',
      model: 'scripted/model',
      strategy: 'single-pass',
      diff: parseCaseDiff(c.diff),
      llm,
      task: EVAL_TASK_TEXT,
    });
    const frozen: FrozenCase = {
      id: c.name,
      name: c.name,
      expectation_kind: c.expectation_kind,
      file: c.file,
      start_line: c.start_line,
      end_line: c.end_line,
      input: { diff: c.diff, files: [{ path: c.file, status: 'added', additions: 1, deletions: 0 }], meta: {} },
    };
    const score = scoreCase(frozen, { kept: outcome.review.findings, dropped: outcome.dropped });
    scored.push({ frozenCaseId: c.name, expectationKind: c.expectation_kind, score, errored: false, costUsd: 0 });
  }
  return { metrics: aggregateRun(scored).metrics, llm };
}

describe('sensitivity proxy (model-free)', () => {
  it('good output scores recall 1 and precision 1, with exactly one scripted call per case', async () => {
    const { metrics, llm } = await runSuite('good');
    // the engine called the provider once per curated case and nothing else
    expect(llm.calls).toBe(CURATED_EVAL_CASES.length);
    // every must_find case is found
    expect(metrics.recall).toBe(1);
    // nothing was flagged on a clean hunk
    expect(metrics.precision).toBe(1);
  });

  it('precision proxy drops >= 10 pp with noisy output', async () => {
    const good = (await runSuite('good')).metrics;
    const noisy = (await runSuite('noisy')).metrics;
    // flagging clean hunks produces false positives
    expect(noisy.false_positives).toBeGreaterThan(0);
    // the labelled-location precision proxy falls by at least 10 percentage points
    expect(good.precision! - noisy.precision!).toBeGreaterThanOrEqual(0.1);
    // recall is untouched by noise, so the change is attributable to precision
    expect(noisy.recall).toBe(good.recall);
  });

  it('recall drops >= 10 pp with empty output', async () => {
    const good = (await runSuite('good')).metrics;
    const empty = (await runSuite('empty')).metrics;
    // an empty reviewer finds none of the must_find cases
    expect(good.recall! - empty.recall!).toBeGreaterThanOrEqual(0.1);
    // with no findings there is no precision to report
    expect(empty.precision).toBeNull();
  });
});
