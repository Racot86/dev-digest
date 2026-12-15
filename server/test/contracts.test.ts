import { describe, it, expect } from 'vitest';
import {
  Review,
  Finding,
  Intent,
  BlastRadius,
  Risks,
  PrBrief,
  PrBriefResponse,
  PrHistory,
  SmartDiff,
  Conformance,
  Onboarding,
  MemoryItem,
  RunTrace,
  Settings,
  Repo,
  PrDetail,
  EvalCase,
  EvalCaseInputSnapshot,
  EvalCaseCreate,
  EvalCasePatch,
  EvalAgentConfigSnapshot,
  EvalRun,
} from '@devdigest/shared';

/**
 * Contract tests — parse/round-trip the fixtures from data.jsx/data2.jsx
 * so feature agents can rely on the schemas matching the prototype data.
 */
describe('AI contracts parse fixtures', () => {
  it('Review + Finding (data.jsx VERDICT/FINDINGS)', () => {
    const review = Review.parse({
      verdict: 'request_changes',
      summary: 'Two blockers before merge.',
      score: 61,
      findings: [
        {
          id: 'f1',
          severity: 'CRITICAL',
          category: 'security',
          title: 'Hardcoded Stripe secret key in commit',
          file: 'src/config.ts',
          start_line: 12,
          end_line: 12,
          rationale: 'Line 12 contains a literal `sk_live_` Stripe key.',
          suggestion: 'Move to env and rotate.',
          confidence: 0.98,
          kind: 'secret_leak',
        },
      ],
    });
    expect(review.findings).toHaveLength(1);
    expect(review.score).toBe(61);
  });

  it('lethal-trifecta Finding variant', () => {
    const f = Finding.parse({
      id: 'f2',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Lethal trifecta',
      file: 'src/api/public/webhooks.ts',
      start_line: 61,
      end_line: 74,
      rationale: 'all three legs present',
      confidence: 0.79,
      kind: 'lethal_trifecta',
      trifecta_components: ['private_data_access', 'untrusted_input', 'exfil_path'],
      evidence: [{ component: 'untrusted_input', file: 'src/api/public/webhooks.ts', line: 61 }],
    });
    expect(f.trifecta_components).toContain('exfil_path');
  });

  it('BlastRadius: additive fields parse, bogus reason is rejected, old payload still parses', () => {
    const full = {
      changed_symbols: [{ name: 'foo', file: 'a.ts', kind: 'function' }],
      downstream: [
        {
          symbol: 'foo',
          callers: [{ name: 'h', file: 'b.ts', line: 3 }],
          endpoints_affected: ['GET /x'],
          crons_affected: [],
          file: 'a.ts',
          rank: 4.5,
        },
      ],
      summary: 's',
      stats: { symbols: 1, callers: 1, endpoints: 1, crons: 0 },
      limits: { max_callers_per_symbol: 20, bfs_depth: 2 },
      degraded: true,
      reason: 'index_partial',
      unattributed_endpoints: ['POST /y'],
    };
    const parsed = BlastRadius.parse(full);
    expect(parsed.downstream[0]).toMatchObject({ file: 'a.ts', rank: 4.5 });
    expect(parsed.unattributed_endpoints).toEqual(['POST /y']);
    expect(BlastRadius.safeParse({ ...full, reason: 'bogus' }).success).toBe(false);
    expect(
      BlastRadius.safeParse({
        changed_symbols: [],
        downstream: [{ symbol: 's', callers: [], endpoints_affected: [], crons_affected: [] }],
        summary: 's',
      }).success,
    ).toBe(true);
  });

  it('Intent / BlastRadius / Risks / PrHistory', () => {
    expect(() =>
      Intent.parse({ intent: 'x', in_scope: ['a'], out_of_scope: ['b'] }),
    ).not.toThrow();
    expect(() =>
      BlastRadius.parse({
        changed_symbols: [{ name: 'rateLimit', file: 'a.ts', kind: 'function' }],
        downstream: [
          {
            symbol: 'rateLimit',
            callers: [{ name: 'publicRouter', file: 'b.ts', line: 23 }],
            endpoints_affected: ['GET /x'],
            crons_affected: ['c'],
          },
        ],
        summary: 's',
      }),
    ).not.toThrow();
    expect(() =>
      Risks.parse({
        risks: [{ kind: 'security', title: 't', explanation: 'e', severity: 'high', file_refs: ['a.ts'] }],
      }),
    ).not.toThrow();
    expect(() =>
      PrHistory.parse({
        history: [
          {
            pr_number: 401,
            title: 't',
            merged_at: '2026-03-18',
            author: 'a',
            files_overlap: [],
            notes: 'n',
          },
        ],
      }),
    ).not.toThrow();
  });

  it('SmartDiff (data.jsx DIFF)', () => {
    const d = SmartDiff.parse({
      groups: [
        {
          role: 'core',
          files: [{ path: 'a.ts', additions: 84, deletions: 0, finding_lines: [28, 52] }],
        },
      ],
      split_suggestion: { too_big: false, total_lines: 285, proposed_splits: [] },
    });
    expect(d.groups[0]!.role).toBe('core');
  });

  it('SmartDiff accepts one group per role and rejects an unknown role', () => {
    const roles = ['core', 'tests', 'wiring', 'docs', 'boilerplate'] as const;
    const split = { too_big: false, total_lines: 0, proposed_splits: [] };
    const d = SmartDiff.parse({
      groups: roles.map((role) => ({ role, files: [] })),
      split_suggestion: split,
    });
    expect(d.groups.map((g) => g.role)).toEqual([...roles]);
    expect(() =>
      SmartDiff.parse({ groups: [{ role: 'vendor', files: [] }], split_suggestion: split }),
    ).toThrow();
  });

  it('Conformance / Onboarding / MemoryItem', () => {
    expect(() =>
      Conformance.parse({
        spec_id: 's1',
        spec_title: 'Spec',
        items: [{ requirement: 'r', status: 'implemented' }],
        completeness_pct: 80,
      }),
    ).not.toThrow();
    expect(() =>
      Onboarding.parse({
        sections: [{ kind: 'architecture', title: 'T', body: 'b', links: [] }],
      }),
    ).not.toThrow();
    expect(() =>
      MemoryItem.parse({
        content: 'c',
        scope: 'team',
        kind: 'decision',
        confidence: 0.92,
        sources: [{ pr: 401, context: 'ctx' }],
      }),
    ).not.toThrow();
  });

  it('RunTrace (data2.jsx TRACE single-document)', () => {
    const trace = RunTrace.parse({
      config: { agent: 'Security Reviewer', version: 'v7', model: 'gpt-4.1', pr: 482, source: 'local' },
      stats: { duration_ms: 8200, tokens_in: 14820, tokens_out: 1240, cost_usd: 0.012, findings: 3, grounding: '3/3 passed' },
      prompt_assembly: { system: 's', user: 'u' },
      tool_calls: [{ tool: 'read_file', args: "'src/config.ts'", meta: '1,240 bytes', ms: 120 }],
      raw_output: '{}',
      memory_pulled: [{ pr: 288, text: 'verified via stripe-signature' }],
      specs_read: ['specs/security-baseline.md'],
      log: [{ t: '00.00', kind: 'info', msg: 'started' }],
    });
    expect(trace.tool_calls).toHaveLength(1);
  });
});

describe('platform DTOs', () => {
  it('Settings defaults + passthrough', () => {
    const s = Settings.parse({ extra_key: 'x' });
    expect(s.theme).toBe('dark');
    expect((s as Record<string, unknown>).extra_key).toBe('x');
  });

  it('Repo + PrDetail', () => {
    expect(() =>
      Repo.parse({
        id: 'r1',
        workspace_id: 'w1',
        owner: 'acme',
        name: 'payments-api',
        full_name: 'acme/payments-api',
        default_branch: 'main',
        clone_path: null,
        last_polled_at: null,
        created_by: null,
      }),
    ).not.toThrow();
    expect(() =>
      PrDetail.parse({
        number: 482,
        title: 't',
        author: 'a',
        branch: 'b',
        base: 'main',
        head_sha: 'sha',
        additions: 1,
        deletions: 0,
        files_count: 1,
        status: 'open',
        files: [],
        commits: [],
      }),
    ).not.toThrow();
  });
});

describe('PrBrief contract', () => {
  const risk = { kind: 'k', title: 't', explanation: 'e', severity: 'high', file_refs: ['a.ts'] };
  const brief = (over: Record<string, unknown> = {}) => ({
    summary: 'Why this PR exists.',
    review_focus: [{ file: 'a.ts', line: 3, reason: 'check' }],
    risks: { risks: [risk] },
    intent: null,
    blast: null,
    history: { history: [] },
    head_sha: 'abc',
    generated_at: '2026-12-06T10:00:00.000Z',
    model: { provider: 'openai', model: 'gpt' },
    missing_context: [{ source: 'intent', reason: 'not_stored' }],
    dropped: { risks: 0, review_focus: 0 },
    ...over,
  });

  it('parses a full brief and accepts null intent/blast', () => {
    expect(() => PrBrief.parse(brief())).not.toThrow();
  });

  it('rejects bad summary, risks and focus lines', () => {
    expect(PrBrief.safeParse(brief({ summary: '' })).success).toBe(false);
    expect(PrBrief.safeParse(brief({ summary: 'x'.repeat(601) })).success).toBe(false);
    expect(PrBrief.safeParse(brief({ summary: 'x'.repeat(600) })).success).toBe(true);
    expect(
      PrBrief.safeParse(brief({ risks: { risks: [{ ...risk, file_refs: [] }] } })).success,
    ).toBe(false);
    expect(
      PrBrief.safeParse(brief({ risks: { risks: [{ ...risk, title: '' }] } })).success,
    ).toBe(false);
    for (const line of [0, 1.5]) {
      expect(
        PrBrief.safeParse(brief({ review_focus: [{ file: 'a.ts', line, reason: 'r' }] })).success,
      ).toBe(false);
    }
    expect(
      PrBrief.safeParse(brief({ risks: { risks: Array.from({ length: 9 }, () => risk) } })).success,
    ).toBe(false);
  });

  it('parses PrBriefResponse with a null brief', () => {
    expect(() => PrBriefResponse.parse({ brief: null, stale: false })).not.toThrow();
  });
});

describe('Eval contracts', () => {
  const input = { diff: 'diff --git a/x b/x', files: [], meta: {} };
  const baseCase = {
    id: 'c1',
    agent_id: 'a1',
    name: 'Hardcoded key',
    expectation_kind: 'must_find',
    file: 'src/config.ts',
    start_line: 12,
    end_line: 12,
    severity: 'CRITICAL',
    category: 'security',
    input,
    source_kind: 'finding',
    source_finding_id: 'f1',
    source_pr_id: 'p1',
    source_head_sha: 'abc',
    status: 'active',
    notes: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    last_outcome: { outcome: 'passed', run_id: 'r1', expected: 1, got: 1 },
  };
  const manual = {
    source: 'manual' as const,
    input,
    name: 'n',
    expectation_kind: 'must_find' as const,
    file: 'a.ts',
    start_line: 1,
    end_line: 2,
  };

  it('a full EvalCase round-trips', () => {
    // Contract: parsing a valid wire payload returns the same data.
    expect(EvalCase.parse(baseCase)).toEqual(baseCase);
  });

  it('rejects invalid create fields', () => {
    // Contract: name <= 120 chars, no NUL in file, lines >= 1, enum exact.
    expect(() => EvalCaseCreate.parse({ ...manual, name: 'x'.repeat(121) })).toThrow();
    expect(() => EvalCaseCreate.parse({ ...manual, file: 'a\0b' })).toThrow();
    expect(() => EvalCaseCreate.parse({ ...manual, start_line: 0 })).toThrow();
    expect(() => EvalCaseCreate.parse({ ...manual, expectation_kind: 'nope' })).toThrow();
    expect(EvalCaseCreate.parse({ ...manual, name: 'x'.repeat(120) }).status).toBe('draft');
  });

  it('measures the diff in UTF-8 bytes, not UTF-16 units', () => {
    // Contract: 262,145 'é' = 524,290 bytes (rejected); 524,288 ASCII bytes accepted.
    const base = { files: [], meta: {} };
    expect(() => EvalCaseInputSnapshot.parse({ ...base, diff: 'é'.repeat(262_145) })).toThrow();
    expect(() => EvalCaseInputSnapshot.parse({ ...base, diff: 'a'.repeat(524_288) })).not.toThrow();
  });

  it('finding-sourced create strips a forged input', () => {
    // Contract: the finding branch has no `input`; unknown keys are stripped.
    const parsed = EvalCaseCreate.parse({
      source: 'finding',
      source_finding_id: '00000000-0000-4000-8000-000000000001',
      name: 'n',
      expectation_kind: 'must_find',
      file: 'a.ts',
      start_line: 1,
      end_line: 1,
      input,
    });
    expect('input' in parsed).toBe(false);
  });

  it('patch rejects input and source_finding_id', () => {
    // Contract: the case input and provenance are immutable after save.
    expect(() => EvalCasePatch.parse({ input })).toThrow();
    expect(() => EvalCasePatch.parse({ source_finding_id: 'f' })).toThrow();
    expect(EvalCasePatch.parse({ status: 'active' })).toEqual({ status: 'active' });
  });

  it('config snapshot has no credential-like keys', () => {
    // Contract (AC-65): no key / token / secret field can exist in the snapshot shape.
    const keys = [
      ...Object.keys(EvalAgentConfigSnapshot.shape),
      ...Object.keys(EvalAgentConfigSnapshot.shape.skills.element.shape),
    ];
    expect(keys.filter((k) => /key|token|secret/i.test(k))).toEqual([]);
  });

  it('EvalRun with metrics null parses', () => {
    // Contract: a failed run carries null metrics.
    expect(() =>
      EvalRun.parse({
        id: 'r',
        agent_id: 'a',
        agent_name: 'A',
        status: 'failed',
        provider: 'openai',
        model: 'm',
        prompt_version: 'p',
        agent_version: 1,
        dataset_version: 'd',
        case_count: 1,
        trials: 1,
        metrics: null,
        cost_usd: null,
        tokens_in: 0,
        tokens_out: 0,
        started_at: '2026-01-01T00:00:00Z',
        progress: { done: 0, total: 1 },
        error: 'provider not configured',
      }),
    ).not.toThrow();
  });
});
