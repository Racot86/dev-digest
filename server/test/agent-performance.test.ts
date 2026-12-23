import { describe, it, expect } from 'vitest';
import { AgentPerformanceReport, AgentStatsReport, PeriodQuery } from '@devdigest/shared';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import type { PerformanceReader } from '../src/modules/agent-performance/repository.js';
import { PerformanceService } from '../src/modules/agent-performance/service.js';
import type { DecisionRecord, RunRecord, RunWindow } from '../src/modules/agent-performance/types.js';

const NOW = new Date('2026-06-30T12:00:00.000Z');
const A = { id: 'a', name: 'Alpha' };
const B = { id: 'b', name: 'Beta' };

let seq = 0;
const run = (over: Partial<RunRecord> = {}): RunRecord => ({
  runId: `r${++seq}`,
  agentId: A.id,
  agentName: A.name,
  provider: 'openai',
  model: 'm1',
  status: 'done',
  ranAt: new Date('2026-06-30T10:00:00.000Z'),
  durationMs: 1000,
  costUsd: 0.1,
  findingsCount: 0,
  ...over,
});

const decisions = (runId: string, accepted: number, dismissed: number, pending = 0): DecisionRecord[] =>
  [
    ...Array.from({ length: accepted }, () => [NOW, null]),
    ...Array.from({ length: dismissed }, () => [null, NOW]),
    ...Array.from({ length: pending }, () => [null, null]),
  ].map(([acceptedAt, dismissedAt]) => ({
    runId,
    severity: 'WARNING',
    acceptedAt: acceptedAt ?? null,
    dismissedAt: dismissedAt ?? null,
  }));

/** In-memory reader applying the same window rule as the SQL. */
function service(runs: RunRecord[], found: DecisionRecord[] = [], agents = [A, B]) {
  const within = (w: RunWindow, agentId?: string) =>
    runs.filter(
      (r) =>
        r.ranAt >= w.from &&
        (!w.toExclusive || r.ranAt < w.toExclusive) &&
        (!agentId || r.agentId === agentId),
    );
  const reader: PerformanceReader = {
    listAgents: async () => agents,
    getAgent: async (_ws, id) => agents.find((a) => a.id === id),
    listRuns: async (_ws, w, agentId) => within(w, agentId),
    listDecisions: async (_ws, w, agentId) => {
      const ids = new Set(within(w, agentId).map((r) => r.runId));
      return found.filter((d) => ids.has(d.runId));
    },
  };
  return new PerformanceService(reader, () => NOW);
}

const query = (q: Record<string, string> = {}) => PeriodQuery.parse(q);

describe('period rules', () => {
  const at = (iso: string) => run({ ranAt: new Date(iso) });

  it('1d and 30d are rolling windows with an inclusive start', async () => {
    const svc = service([
      at('2026-06-29T12:00:00.000Z'),
      at('2026-06-29T11:59:59.999Z'),
      at('2026-05-31T12:00:00.000Z'),
      at('2026-05-31T11:59:59.999Z'),
    ]);
    expect((await svc.report('w', query({ period: '1d' }))).summary.runs).toBe(1);
    expect((await svc.report('w', query())).summary.runs).toBe(3);
  });

  it('custom covers whole UTC days, both ends included', async () => {
    const svc = service([
      at('2026-06-09T23:59:59.999Z'),
      at('2026-06-10T00:00:00.000Z'),
      at('2026-06-11T23:59:59.999Z'),
      at('2026-06-12T00:00:00.000Z'),
    ]);
    const q = query({ period: 'custom', from: '2026-06-10', to: '2026-06-11' });
    const report = await svc.report('w', q);
    expect(report.summary.runs).toBe(2);
    expect((await svc.agentStats('w', 'a', q)).runs).toBe(2);
    expect(report.period).toMatchObject({ from: '2026-06-10T00:00:00.000Z', to: '2026-06-12T00:00:00.000Z' });
  });

  it('rejects incomplete, reversed and impossible custom periods', () => {
    expect(PeriodQuery.safeParse({ period: 'custom', from: '2026-06-01' }).success).toBe(false);
    expect(PeriodQuery.safeParse({ period: 'custom', from: '2026-06-02', to: '2026-06-01' }).success).toBe(false);
    expect(PeriodQuery.safeParse({ period: 'custom', from: '2026-02-31', to: '2026-03-01' }).success).toBe(false);
    expect(PeriodQuery.safeParse({ period: 'custom', from: '0000-01-01', to: '2026-01-01' }).success).toBe(false);
    expect(PeriodQuery.safeParse({ period: 'custom', from: '2026-01-01', to: '9999-12-31' }).success).toBe(false);
  });
});

describe('counting and accept rate', () => {
  it('counts finished runs only and reports the running ones separately', async () => {
    const svc = service([run(), run({ status: 'failed', costUsd: null }), run({ status: 'cancelled' }), run({ status: 'running' })]);
    const report = await svc.report('w', query());
    expect(report.summary.runs).toBe(3);
    expect(report.in_progress_runs).toBe(1);
  });

  it('accept rate excludes pending findings from the denominator', async () => {
    const r = run();
    const stats = await service([r], decisions(r.runId, 3, 1, 6)).agentStats('w', 'a', query());
    expect(stats).toMatchObject({ accepted: 3, dismissed: 1, pending: 6, decided: 4, findings_total: 10 });
    expect(stats.accept_rate).toBe(0.75);
    expect(stats.small_sample).toBe(true);
  });

  it('is null without decisions and not small once the minimum is reached', async () => {
    const a = run();
    const b = run({ agentId: B.id });
    const report = await service([a, b], [...decisions(a.runId, 0, 0, 2), ...decisions(b.runId, 0, 5)]).report('w', query());
    const [alpha, beta] = report.agents;
    expect(alpha).toMatchObject({ accept_rate: null, decided: 0, small_sample: false });
    expect(beta).toMatchObject({ accept_rate: 0, decided: 5, small_sample: false });
  });

  it('averages duration over successful runs only', async () => {
    const svc = service([run({ durationMs: 3000 }), run({ status: 'failed', durationMs: 0 })]);
    expect((await svc.report('w', query())).summary.avg_duration_ms).toBe(3000);
  });
});

describe('cost reconciliation', () => {
  const runs = [
    run({ costUsd: 0.1 }),
    run({ costUsd: 0.2, model: 'm2' }),
    run({ costUsd: null }),
    run({ costUsd: 0.0007, model: null }),
    run({ costUsd: 0.3, agentId: null, agentName: null }),
    run({ costUsd: 0.05, agentId: B.id, model: 'm2' }),
  ];
  const sum = (values: (number | null)[]) => values.reduce<number>((a, b) => a + (b ?? 0), 0);

  it('total equals the agent rows and each breakdown', async () => {
    const report = await service(runs).report('w', query());
    const total = report.summary.total_cost_usd!;
    expect(total).toBeCloseTo(0.6507, 10);
    expect(sum(report.agents.map((r) => r.total_cost_usd))).toBeCloseTo(total, 10);
    expect(sum(report.cost_by_agent.map((r) => r.cost_usd))).toBeCloseTo(total, 10);
    expect(sum(report.cost_by_model.map((r) => r.cost_usd))).toBeCloseTo(total, 10);
    for (const row of report.agents) {
      expect(sum(row.models.map((m) => m.total_cost_usd))).toBeCloseTo(row.total_cost_usd ?? 0, 10);
      expect(sum(row.models.map((m) => m.runs))).toBe(row.runs);
    }
    expect(AgentPerformanceReport.parse(report)).toEqual(report);
  });

  it('keeps unpriced, model-less and deleted-agent runs visible', async () => {
    const report = await service(runs).report('w', query());
    expect(report.summary).toMatchObject({ runs: 6, priced_runs: 5, unpriced_runs: 1 });
    expect(report.agents.find((r) => r.agent_id === null)).toMatchObject({ runs: 1, total_cost_usd: 0.3 });
    expect(report.cost_by_model.find((m) => m.model === null)).toMatchObject({ runs: 1, cost_usd: 0.0007 });
    expect(report.summary.most_active_agent).toEqual({ agent_id: 'a', agent_name: 'Alpha', runs: 4 });
  });

  it('reports missing cost as null, never zero', async () => {
    const report = await service([run({ costUsd: null })]).report('w', query());
    expect(report.summary).toMatchObject({ total_cost_usd: null, avg_cost_usd: null });
    const beta = report.agents.find((r) => r.agent_id === 'b');
    expect(beta).toMatchObject({ runs: 0, total_cost_usd: null, accept_rate: null, last_run_at: null });
  });

  it('gives the Stats tab the same numbers as the dashboard row', async () => {
    const svc = service(runs);
    const row = (await svc.report('w', query())).agents.find((r) => r.agent_id === 'a')!;
    const stats = await svc.agentStats('w', 'a', query());
    expect(stats).toMatchObject({
      runs: row.runs,
      total_cost_usd: row.total_cost_usd,
      avg_cost_usd: row.avg_cost_usd,
      avg_latency_ms: row.avg_duration_ms,
      unpriced_runs: row.unpriced_runs,
      models: row.models,
    });
    expect(AgentStatsReport.parse(stats)).toEqual(stats);
  });

  it('404s for an agent outside the workspace', async () => {
    await expect(service([]).agentStats('w', 'nope', query())).rejects.toThrow('Agent not found');
  });
});

describe('routes (no DB)', () => {
  it('rejects a bad period on both endpoints with 422', async () => {
    const app = await buildApp({ config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv) });
    for (const url of ['/agent-performance?period=7d', '/agents/00000000-0000-0000-0000-000000000000/stats?period=custom']) {
      expect((await app.inject({ method: 'GET', url })).statusCode).toBe(422);
    }
    await app.close();
  });
});
