import { and, eq, gte, lt, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { AgentRef, DecisionRecord, RunRecord, RunWindow } from './types.js';

/** Read-only data access of the module. Every query is workspace-scoped. */
export interface PerformanceReader {
  listAgents(workspaceId: string): Promise<AgentRef[]>;
  getAgent(workspaceId: string, id: string): Promise<AgentRef | undefined>;
  listRuns(workspaceId: string, window: RunWindow, agentId?: string): Promise<RunRecord[]>;
  listDecisions(workspaceId: string, window: RunWindow, agentId?: string): Promise<DecisionRecord[]>;
}

/** Runs are placed in a period by `ran_at` (start time). */
function runConditions(workspaceId: string, window: RunWindow, agentId?: string): SQL[] {
  const conditions = [eq(t.agentRuns.workspaceId, workspaceId), gte(t.agentRuns.ranAt, window.from)];
  if (window.toExclusive) conditions.push(lt(t.agentRuns.ranAt, window.toExclusive));
  if (agentId) conditions.push(eq(t.agentRuns.agentId, agentId));
  return conditions;
}

export class PerformanceRepository implements PerformanceReader {
  constructor(private readonly db: Db) {}

  async listAgents(workspaceId: string): Promise<AgentRef[]> {
    return this.db
      .select({ id: t.agents.id, name: t.agents.name })
      .from(t.agents)
      .where(eq(t.agents.workspaceId, workspaceId));
  }

  async getAgent(workspaceId: string, id: string): Promise<AgentRef | undefined> {
    const [row] = await this.db
      .select({ id: t.agents.id, name: t.agents.name })
      .from(t.agents)
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.id, id)));
    return row;
  }

  async listRuns(workspaceId: string, window: RunWindow, agentId?: string): Promise<RunRecord[]> {
    return this.db
      .select({
        runId: t.agentRuns.id,
        agentId: t.agents.id,
        agentName: t.agents.name,
        provider: t.agentRuns.provider,
        model: t.agentRuns.model,
        status: t.agentRuns.status,
        ranAt: t.agentRuns.ranAt,
        durationMs: t.agentRuns.durationMs,
        costUsd: t.agentRuns.costUsd,
        findingsCount: t.agentRuns.findingsCount,
      })
      .from(t.agentRuns)
      .leftJoin(t.agents, and(eq(t.agents.id, t.agentRuns.agentId), eq(t.agents.workspaceId, workspaceId)))
      .where(and(...runConditions(workspaceId, window, agentId)));
  }

  /** Current decision of every finding produced by the runs of the period. */
  async listDecisions(workspaceId: string, window: RunWindow, agentId?: string): Promise<DecisionRecord[]> {
    return this.db
      .select({
        runId: t.agentRuns.id,
        severity: t.findings.severity,
        acceptedAt: t.findings.acceptedAt,
        dismissedAt: t.findings.dismissedAt,
      })
      .from(t.findings)
      .innerJoin(t.reviews, eq(t.reviews.id, t.findings.reviewId))
      .innerJoin(t.agentRuns, eq(t.agentRuns.id, t.reviews.runId))
      .where(and(eq(t.reviews.workspaceId, workspaceId), ...runConditions(workspaceId, window, agentId)));
  }
}
