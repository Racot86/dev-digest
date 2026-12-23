/** Pure metric math shared by the dashboard and the per-agent Stats. */
import type { PerfMetrics, PerfModelSplit } from '@devdigest/shared';
import { COST_UNITS_PER_USD, MIN_DECIDED } from './constants.js';
import type { DecisionRecord, RunRecord } from './types.js';

export type DecisionsByRun = ReadonlyMap<string, readonly DecisionRecord[]>;

/** Every finished run counts (done, failed, cancelled); only running ones do not. */
export function isCounted(run: RunRecord): boolean {
  return run.status !== 'running';
}

export function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

const mean = (values: number[]): number | null =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

export function computeMetrics(runs: readonly RunRecord[], decisions: DecisionsByRun): PerfMetrics {
  let priced = 0;
  let costUnits = 0;
  let accepted = 0;
  let dismissed = 0;
  let pending = 0;
  let last: number | null = null;
  const durations: number[] = [];

  for (const run of runs) {
    if (run.costUsd != null) {
      priced += 1;
      costUnits += Math.round(run.costUsd * COST_UNITS_PER_USD);
    }
    if (run.status === 'done' && run.durationMs != null) durations.push(run.durationMs);
    last = last == null ? run.ranAt.getTime() : Math.max(last, run.ranAt.getTime());
    for (const finding of decisions.get(run.runId) ?? []) {
      if (finding.acceptedAt) accepted += 1;
      else if (finding.dismissedAt) dismissed += 1;
      else pending += 1;
    }
  }

  const decided = accepted + dismissed;
  return {
    runs: runs.length,
    priced_runs: priced,
    unpriced_runs: runs.length - priced,
    total_cost_usd: priced ? costUnits / COST_UNITS_PER_USD : null,
    avg_cost_usd: priced ? costUnits / COST_UNITS_PER_USD / priced : null,
    avg_duration_ms: mean(durations),
    accepted,
    dismissed,
    pending,
    decided,
    accept_rate: decided ? accepted / decided : null,
    small_sample: decided > 0 && decided < MIN_DECIDED,
    last_run_at: last == null ? null : new Date(last).toISOString(),
  };
}

/** One entry per (provider, model); runs without a model share one "unknown" entry. */
export function splitByModel(runs: readonly RunRecord[], decisions: DecisionsByRun): PerfModelSplit[] {
  const groups = groupBy(runs, (r) => (r.model ? JSON.stringify([r.provider, r.model]) : ''));
  return [...groups.values()]
    .map((group) => ({
      provider: group[0]!.model ? group[0]!.provider : null,
      model: group[0]!.model || null,
      ...computeMetrics(group, decisions),
    }))
    .sort((a, b) => b.runs - a.runs || (a.model ?? '').localeCompare(b.model ?? ''));
}
