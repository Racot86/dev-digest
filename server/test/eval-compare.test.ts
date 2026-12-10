import { describe, it, expect } from 'vitest';
import type { EvalRun, EvalAgentConfigSnapshot } from '@devdigest/shared';
import { compareRuns, type CompareSide } from '../src/modules/eval/compare.js';

const metrics = (o: Partial<NonNullable<EvalRun['metrics']>> = {}) => ({
  recall: 0.5,
  precision: 0.5,
  grounding_pass_rate: 0.8,
  invalid_citation_count: 2,
  true_positives: 1,
  false_positives: 1,
  unlabelled_findings: 0,
  duplicate_findings: 0,
  cases_passed: 1,
  cases_total: 2,
  cases_errored: 0,
  ...o,
});

const run = (id: string, started: string, o: Partial<EvalRun> = {}): EvalRun => ({
  id,
  agent_id: 'ag',
  agent_name: 'Agent',
  status: 'done',
  provider: 'openai',
  model: 'm',
  prompt_version: 'pv',
  agent_version: 1,
  dataset_version: 'ds1',
  case_count: 2,
  trials: 1,
  metrics: metrics(),
  cost_usd: 0.1,
  tokens_in: 1,
  tokens_out: 1,
  started_at: started,
  progress: { done: 2, total: 2 },
  ...o,
});

const cfg = (o: Partial<EvalAgentConfigSnapshot> = {}): EvalAgentConfigSnapshot => ({
  provider: 'openai',
  model: 'm',
  strategy: 's',
  system_prompt: 'p',
  agent_version: 1,
  skills: [],
  context: 'diff_only',
  ...o,
});

const side = (r: EvalRun, o: Partial<CompareSide> = {}): CompareSide => ({
  run: r,
  config: cfg(),
  cases: [
    { id: 'c1', name: 'one', hash: 'h1' },
    { id: 'c2', name: 'two', hash: 'h2' },
  ],
  results: [
    { frozen_case_id: 'c1', passed: true, errored: false },
    { frozen_case_id: 'c2', passed: false, errored: false },
  ],
  ...o,
});

describe('compareRuns', () => {
  it('computes deltas older->newer, skills diff, prompts and flips (AC-45)', () => {
    const older = side(run('r1', '2026-01-01T00:00:00Z'), {
      config: cfg({ system_prompt: 'old', skills: [{ id: 's1', name: 'S1', version: 1, body: 'b' }, { id: 's2', name: 'S2', version: 1, body: 'b' }] }),
    });
    const newer = side(
      run('r2', '2026-01-02T00:00:00Z', { metrics: metrics({ recall: 1, precision: 0.25, invalid_citation_count: 5 }), cost_usd: 0.3 }),
      {
        config: cfg({ system_prompt: 'new', skills: [{ id: 's1', name: 'S1', version: 2, body: 'b' }, { id: 's3', name: 'S3', version: 1, body: 'b' }] }),
        results: [
          { frozen_case_id: 'c1', passed: false, errored: false },
          { frozen_case_id: 'c2', passed: false, errored: false },
        ],
      },
    );
    // passing the sides newest-first still yields older->newer ordering
    const r = compareRuns(newer, older);
    expect(r.a.id).toBe('r1');
    // metric deltas are newer minus older
    expect(r.deltas.recall).toBeCloseTo(0.5);
    expect(r.deltas.precision).toBeCloseTo(-0.25);
    expect(r.deltas.invalid_citation_count).toBe(3);
    expect(r.deltas.cost_usd).toBeCloseTo(0.2);
    // prompts and skill changes are reported
    expect(r.system_prompt).toEqual({ a: 'old', b: 'new' });
    expect(r.skills_diff).toEqual({ added: ['S3'], removed: ['S2'], version_changed: ['S1'] });
    // only c1 flipped
    expect(r.flipped_cases).toEqual([{ case_id: 'c1', name: 'one', a_passed: true, b_passed: false }]);
    // identical datasets: no warnings
    expect(r.same_dataset).toBe(true);
    expect(r.warnings).toEqual([]);
  });

  it('warns on different datasets and lists added/removed/changed ids (AC-46)', () => {
    const a = side(run('r1', '2026-01-01T00:00:00Z'));
    const b = side(run('r2', '2026-01-02T00:00:00Z', { dataset_version: 'ds2' }), {
      cases: [
        { id: 'c1', name: 'one', hash: 'CHANGED' },
        { id: 'c3', name: 'three', hash: 'h3' },
      ],
    });
    const r = compareRuns(a, b);
    // datasets differ and the diff is listed
    expect(r.same_dataset).toBe(false);
    expect(r.dataset_diff).toEqual({ added: ['c3'], removed: ['c2'], changed: ['c1'] });
    // a like-for-like warning is present
    expect(r.warnings.some((w) => /not like-for-like/.test(w))).toBe(true);
  });

  it('shows no deltas for a non-done run and warns about partial runs (AC-47)', () => {
    const a = side(run('r1', '2026-01-01T00:00:00Z'));
    const failed = side(run('r2', '2026-01-02T00:00:00Z', { status: 'failed', metrics: null }));
    const r = compareRuns(a, failed);
    // no deltas when a run is not done
    expect(r.deltas).toEqual({ recall: null, precision: null, grounding_pass_rate: null, invalid_citation_count: null, cost_usd: null });
    // the failed run is called out
    expect(r.warnings.some((w) => /Run B is failed/.test(w))).toBe(true);

    const partial = side(run('r3', '2026-01-03T00:00:00Z', { metrics: metrics({ cases_errored: 1 }) }));
    // a partial run warns with the errored count
    expect(compareRuns(a, partial).warnings).toContain('Run B is a partial run: 1 errored.');
  });

  it('a case errored in one run is not a flip; null cost gives a null cost delta', () => {
    const a = side(run('r1', '2026-01-01T00:00:00Z'));
    const b = side(run('r2', '2026-01-02T00:00:00Z', { cost_usd: null }), {
      results: [
        { frozen_case_id: 'c1', passed: false, errored: true },
        { frozen_case_id: 'c2', passed: true, errored: false },
      ],
    });
    const r = compareRuns(a, b);
    // c1 errored in B so it cannot flip; c2 did flip
    expect(r.flipped_cases.map((f) => f.case_id)).toEqual(['c2']);
    // unknown cost on either side gives no cost delta
    expect(r.deltas.cost_usd).toBeNull();
  });
});
