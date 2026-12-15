import { z } from 'zod';
import { Severity } from './findings.js';
import { FindingRecord } from './review-api.js';

/**
 * A5 — Observability / Multi-agent contracts (L07).
 *
 * These contracts sit alongside A2's `review-api.ts`:
 *   - MultiAgentRun        GET /multi-agent-runs/:id
 *   - MultiAgentRunListItem GET /repos/:id/multi-agent-runs
 *   - AgentRunEstimate     GET /multi-agent/estimates
 *   - AgentColumn          one agent's column in the multi-agent view
 *   - FindingGroup / FindingGroupMember / GroupTake  similar findings grouped
 *                          on read, with where agents disagree
 *   - AgentStats           per-agent quality aggregates (GET /agents/:id/stats)
 *   - CuratorResult        the cross-session memory curator outcome
 *
 * The single-document run trace itself stays in `contracts/trace.ts` (RunTrace).
 */

// ---------------------------------------------------------------------------
// Multi-Agent Review
// ---------------------------------------------------------------------------

/** One agent's result column in the multi-agent review. */
export const AgentColumn = z.object({
  run_id: z.string(),
  /** Null when the agent was deleted after the run (FK set null). */
  agent_id: z.string().nullable(),
  agent_name: z.string(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  status: z.enum(['done', 'failed', 'running', 'cancelled']),
  verdict: z.string().nullable(),
  score: z.number().int().nullable(),
  summary: z.string().nullable(),
  duration_ms: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  error: z.string().nullable(),
  tokens_in: z.number().int().nullable(),
  tokens_out: z.number().int().nullable(),
  grounding: z.string().nullable(),
  findings: z.array(FindingRecord),
});
export type AgentColumn = z.infer<typeof AgentColumn>;

/** One agent's finding inside a similar-findings group. */
export const FindingGroupMember = z.object({
  finding_id: z.string(),
  run_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string(),
  title: z.string(),
  severity: Severity,
  start_line: z.number().int(),
  end_line: z.number().int(),
  rationale: z.string(),
});
export type FindingGroupMember = z.infer<typeof FindingGroupMember>;

/** One agent's stance on a group. */
export const GroupTake = z.object({
  run_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string(),
  /** Severity if the agent flagged it, or 'ignored' when it reviewed but did not. */
  verdict: z.union([Severity, z.literal('ignored')]),
  note: z.string(),
});
export type GroupTake = z.infer<typeof GroupTake>;

/**
 * Similar findings from different agents grouped on read (not stored).
 * `is_conflict` = at least one agent flagged it and another that also
 * reviewed did not, or the flagged severities diverge.
 */
export const FindingGroup = z.object({
  key: z.string(),
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  title: z.string(),
  severity: Severity,
  members: z.array(FindingGroupMember),
  takes: z.array(GroupTake),
  is_conflict: z.boolean(),
});
export type FindingGroup = z.infer<typeof FindingGroup>;

/** Derived from the group's agent runs: running | done | partial | failed. */
export const MultiAgentRunStatus = z.enum(['running', 'done', 'partial', 'failed']);
export type MultiAgentRunStatus = z.infer<typeof MultiAgentRunStatus>;

/** Response of GET /multi-agent-runs/:id. */
export const MultiAgentRun = z.object({
  id: z.string(),
  pr_id: z.string(),
  pr_number: z.number().int().nullish(),
  pr_title: z.string().nullable(),
  repo_id: z.string(),
  ran_at: z.string(),
  agent_count: z.number().int(),
  status: MultiAgentRunStatus,
  total_duration_ms: z.number().int().nullable(),
  total_cost_usd: z.number().nullable(),
  columns: z.array(AgentColumn),
  groups: z.array(FindingGroup),
});
export type MultiAgentRun = z.infer<typeof MultiAgentRun>;

/** Item of GET /repos/:id/multi-agent-runs (newest first, max 10). */
export const MultiAgentRunListItem = z.object({
  id: z.string(),
  pr_id: z.string(),
  pr_number: z.number().int().nullable(),
  pr_title: z.string().nullable(),
  ran_at: z.string(),
  agent_count: z.number().int(),
  status: MultiAgentRunStatus,
});
export type MultiAgentRunListItem = z.infer<typeof MultiAgentRunListItem>;

/** Item of GET /multi-agent/estimates: average over the last <=10 done runs. */
export const AgentRunEstimate = z.object({
  agent_id: z.string(),
  samples: z.number().int().min(0).max(10),
  avg_duration_ms: z.number().int().nullable(),
  avg_cost_usd: z.number().nullable(),
});
export type AgentRunEstimate = z.infer<typeof AgentRunEstimate>;

// ---------------------------------------------------------------------------
// Per-agent Stats (GET /agents/:id/stats)
// ---------------------------------------------------------------------------

/** A single (date, value) point for a sparkline/trend. */
export const StatPoint = z.object({ label: z.string(), value: z.number() });
export type StatPoint = z.infer<typeof StatPoint>;

export const AgentStats = z.object({
  agent_id: z.string(),
  agent_name: z.string(),
  runs: z.number().int(),
  findings_total: z.number().int(),
  /** accept-rate is the headline quality signal. 0..1 over acted findings. */
  accepted: z.number().int(),
  dismissed: z.number().int(),
  pending: z.number().int(),
  accept_rate: z.number().nullable(),
  dismiss_rate: z.number().nullable(),
  avg_findings_per_run: z.number().nullable(),
  total_cost_usd: z.number().nullable(),
  avg_cost_usd: z.number().nullable(),
  avg_latency_ms: z.number().nullable(),
  findings_by_severity: z.object({
    CRITICAL: z.number().int(),
    WARNING: z.number().int(),
    SUGGESTION: z.number().int(),
  }),
  /** recent runs for a small trend chart (oldest→newest). */
  trend: z.array(StatPoint),
});
export type AgentStats = z.infer<typeof AgentStats>;

// ---------------------------------------------------------------------------
// Cross-session memory curator
// ---------------------------------------------------------------------------

/** A merge the curator performed (or would perform in dry-run). */
export const CuratorMerge = z.object({
  kept_id: z.string(),
  merged_ids: z.array(z.string()),
  content: z.string(),
  similarity: z.number(),
});
export type CuratorMerge = z.infer<typeof CuratorMerge>;

export const CuratorResult = z.object({
  scanned: z.number().int(),
  merges: z.array(CuratorMerge),
  removed: z.number().int(),
  dry_run: z.boolean(),
});
export type CuratorResult = z.infer<typeof CuratorResult>;
