import { z } from 'zod';
import { AgentStats } from './observability.js';

/**
 * Agent Performance contracts: GET /agent-performance and GET /agents/:id/stats.
 * Both endpoints take `PeriodQuery` and are computed by the same aggregation.
 * Costs are estimates from stored per-run usage, not reconciled billing.
 */

export const PeriodKind = z.enum(['1d', '30d', 'custom']);
export type PeriodKind = z.infer<typeof PeriodKind>;

/** A real calendar day, `YYYY-MM-DD`, read as UTC. */
const DateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD')
  .refine((v) => {
    const d = new Date(`${v}T00:00:00.000Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, 'Not a calendar date')
  // Year 0000 and 9999-12-31 + 1 day are outside what the database accepts.
  .refine((v) => v >= '1970-01-01' && v <= '9998-12-31', 'Date out of range');

export const PeriodQuery = z
  .object({
    period: PeriodKind.default('30d'),
    from: DateOnly.optional(),
    to: DateOnly.optional(),
  })
  .superRefine((q, ctx) => {
    if (q.period !== 'custom') return;
    if (!q.from || !q.to) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['from'], message: 'custom period needs from and to' });
    } else if (q.from > q.to) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['to'], message: '`to` is before `from`' });
    }
  });
export type PeriodQuery = z.infer<typeof PeriodQuery>;

export const PeriodInfo = z.object({
  kind: PeriodKind,
  /** ISO instants. Custom periods end exclusively at 00:00 UTC after the `to` day. */
  from: z.string(),
  to: z.string(),
  timezone: z.literal('UTC'),
});
export type PeriodInfo = z.infer<typeof PeriodInfo>;

export const PerfMetrics = z.object({
  runs: z.number().int(),
  priced_runs: z.number().int(),
  unpriced_runs: z.number().int(),
  /** Sum over priced runs; null when no run has a price. */
  total_cost_usd: z.number().nullable(),
  /** Mean over priced runs only. */
  avg_cost_usd: z.number().nullable(),
  /** Mean over successful (`done`) runs with a stored duration. */
  avg_duration_ms: z.number().nullable(),
  accepted: z.number().int(),
  dismissed: z.number().int(),
  pending: z.number().int(),
  /** accepted + dismissed: the accept-rate denominator. */
  decided: z.number().int(),
  /** 0..1, null when nothing was decided. */
  accept_rate: z.number().nullable(),
  /** Some decisions, but fewer than `min_decided`. */
  small_sample: z.boolean(),
  last_run_at: z.string().nullable(),
});
export type PerfMetrics = z.infer<typeof PerfMetrics>;

export const PerfModelSplit = PerfMetrics.extend({
  provider: z.string().nullable(),
  /** Null = the run stored no model. */
  model: z.string().nullable(),
});
export type PerfModelSplit = z.infer<typeof PerfModelSplit>;

export const PerfAgentRow = PerfMetrics.extend({
  /** Null = runs whose agent was deleted (one shared row). */
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
  models: z.array(PerfModelSplit),
});
export type PerfAgentRow = z.infer<typeof PerfAgentRow>;

export const PerfAgentCost = z.object({
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
  cost_usd: z.number().nullable(),
  runs: z.number().int(),
  unpriced_runs: z.number().int(),
});
export type PerfAgentCost = z.infer<typeof PerfAgentCost>;

export const PerfModelCost = z.object({
  provider: z.string().nullable(),
  model: z.string().nullable(),
  cost_usd: z.number().nullable(),
  runs: z.number().int(),
  unpriced_runs: z.number().int(),
});
export type PerfModelCost = z.infer<typeof PerfModelCost>;

/** Response of GET /agent-performance. */
export const AgentPerformanceReport = z.object({
  period: PeriodInfo,
  min_decided: z.number().int(),
  /** Runs still executing: not counted anywhere else. */
  in_progress_runs: z.number().int(),
  summary: PerfMetrics.extend({
    most_active_agent: z
      .object({ agent_id: z.string(), agent_name: z.string(), runs: z.number().int() })
      .nullable(),
  }),
  agents: z.array(PerfAgentRow),
  cost_by_agent: z.array(PerfAgentCost),
  cost_by_model: z.array(PerfModelCost),
});
export type AgentPerformanceReport = z.infer<typeof AgentPerformanceReport>;

/** Response of GET /agents/:id/stats: `AgentStats` plus what the period view needs. */
export const AgentStatsReport = AgentStats.extend({
  period: PeriodInfo,
  min_decided: z.number().int(),
  in_progress_runs: z.number().int(),
  decided: z.number().int(),
  small_sample: z.boolean(),
  priced_runs: z.number().int(),
  unpriced_runs: z.number().int(),
  last_run_at: z.string().nullable(),
  models: z.array(PerfModelSplit),
});
export type AgentStatsReport = z.infer<typeof AgentStatsReport>;
