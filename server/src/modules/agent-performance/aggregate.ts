/** Pure builders of the two responses. No I/O: unit-tested without Postgres. */
import type { AgentPerformanceReport, AgentStatsReport, PerfAgentRow, PeriodInfo } from '@devdigest/shared';
import { MIN_DECIDED, TREND_RUNS } from './constants.js';
import { computeMetrics, groupBy, isCounted, splitByModel } from './metrics.js';
import type { AgentRef, DecisionRecord, RunRecord } from './types.js';

export interface AggregateInput {
  runs: readonly RunRecord[];
  decisions: readonly DecisionRecord[];
  period: PeriodInfo;
}

export function buildPerformanceReport(
  input: AggregateInput & { agents: readonly AgentRef[] },
): AgentPerformanceReport {
  const counted = input.runs.filter(isCounted);
  const decisions = groupBy(input.decisions, (d) => d.runId);
  const runsByAgent = groupBy(counted, (r) => r.agentId ?? '');

  const row = (id: string | null, name: string | null, runs: RunRecord[]): PerfAgentRow => ({
    agent_id: id,
    agent_name: name,
    ...computeMetrics(runs, decisions),
    models: splitByModel(runs, decisions),
  });
  const rows = input.agents.map((a) => row(a.id, a.name, runsByAgent.get(a.id) ?? []));
  const listed = new Set(input.agents.map((a) => a.id));
  // Anything not owned by a listed agent lands in one bucket so no run disappears.
  const orphans = counted.filter((r) => !r.agentId || !listed.has(r.agentId));
  if (orphans.length) rows.push(row(null, null, orphans));
  rows.sort((a, b) => b.runs - a.runs || (a.agent_name ?? '').localeCompare(b.agent_name ?? ''));

  const top = rows.find((r) => r.agent_id !== null && r.runs > 0);
  const active = rows.filter((r) => r.runs > 0);

  return {
    period: input.period,
    min_decided: MIN_DECIDED,
    in_progress_runs: input.runs.length - counted.length,
    summary: {
      ...computeMetrics(counted, decisions),
      most_active_agent: top
        ? { agent_id: top.agent_id!, agent_name: top.agent_name!, runs: top.runs }
        : null,
    },
    agents: rows,
    cost_by_agent: active
      .map((r) => ({
        agent_id: r.agent_id,
        agent_name: r.agent_name,
        cost_usd: r.total_cost_usd,
        runs: r.runs,
        unpriced_runs: r.unpriced_runs,
      }))
      .sort((a, b) => (b.cost_usd ?? -1) - (a.cost_usd ?? -1)),
    cost_by_model: splitByModel(counted, decisions)
      .map((m) => ({
        provider: m.provider,
        model: m.model,
        cost_usd: m.total_cost_usd,
        runs: m.runs,
        unpriced_runs: m.unpriced_runs,
      }))
      .sort((a, b) => (b.cost_usd ?? -1) - (a.cost_usd ?? -1)),
  };
}

export function buildAgentStats(input: AggregateInput & { agent: AgentRef }): AgentStatsReport {
  const own = input.runs.filter((r) => r.agentId === input.agent.id);
  const counted = own.filter(isCounted);
  const ids = new Set(counted.map((r) => r.runId));
  const findings = input.decisions.filter((d) => ids.has(d.runId));
  const decisions = groupBy(findings, (d) => d.runId);
  const m = computeMetrics(counted, decisions);
  const withCount = counted.filter((r) => r.status === 'done' && r.findingsCount != null);
  const bySeverity = (severity: string) => findings.filter((f) => f.severity === severity).length;

  return {
    agent_id: input.agent.id,
    agent_name: input.agent.name,
    period: input.period,
    min_decided: MIN_DECIDED,
    in_progress_runs: own.length - counted.length,
    runs: m.runs,
    priced_runs: m.priced_runs,
    unpriced_runs: m.unpriced_runs,
    findings_total: findings.length,
    accepted: m.accepted,
    dismissed: m.dismissed,
    pending: m.pending,
    decided: m.decided,
    small_sample: m.small_sample,
    accept_rate: m.accept_rate,
    dismiss_rate: m.decided ? m.dismissed / m.decided : null,
    avg_findings_per_run: withCount.length
      ? withCount.reduce((sum, r) => sum + r.findingsCount!, 0) / withCount.length
      : null,
    total_cost_usd: m.total_cost_usd,
    avg_cost_usd: m.avg_cost_usd,
    avg_latency_ms: m.avg_duration_ms,
    last_run_at: m.last_run_at,
    findings_by_severity: {
      CRITICAL: bySeverity('CRITICAL'),
      WARNING: bySeverity('WARNING'),
      SUGGESTION: bySeverity('SUGGESTION'),
    },
    trend: [...withCount]
      .sort((a, b) => a.ranAt.getTime() - b.ranAt.getTime())
      .slice(-TREND_RUNS)
      .map((r) => ({ label: r.ranAt.toISOString(), value: r.findingsCount! })),
    models: splitByModel(counted, decisions),
  };
}
