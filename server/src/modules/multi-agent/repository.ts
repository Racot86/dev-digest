import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';

/** A persisted finding row (shape of `findings`; kept here so helpers stay schema-free). */
export interface FindingRow {
  id: string;
  reviewId: string;
  file: string;
  startLine: number;
  endLine: number;
  severity: string;
  category: string;
  title: string;
  rationale: string;
  suggestion: string | null;
  confidence: number;
  kind: string;
  trifectaComponents: string[] | null;
  acceptedAt: Date | null;
  dismissedAt: Date | null;
}

export const LIST_LIMIT = 10;
export const ESTIMATE_SAMPLES = 10;

export interface GroupHeadRow {
  id: string;
  prId: string;
  prNumber: number;
  prTitle: string;
  repoId: string;
  ranAt: Date;
}

export interface RunStatusRow {
  groupId: string;
  status: string | null;
}

export interface RunRow {
  runId: string;
  agentId: string | null;
  agentName: string | null;
  traceAgent: string | null;
  provider: string | null;
  model: string | null;
  status: string | null;
  durationMs: number | null;
  costUsd: number | null;
  error: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  grounding: string | null;
  score: number | null;
  reviewId: string | null;
  verdict: string | null;
  summary: string | null;
  reviewScore: number | null;
}

export interface EstimateSample {
  agentId: string;
  durationMs: number | null;
  costUsd: number | null;
}

/** All DB access of the multi-agent module (the only file touching db/schema). */
export class MultiAgentRepository {
  constructor(private readonly db: Db) {}

  /** Newest groups of a repo (workspace-scoped), max LIST_LIMIT. */
  async listHeads(workspaceId: string, repoId: string): Promise<GroupHeadRow[]> {
    return this.db
      .select({
        id: t.multiAgentRuns.id,
        prId: t.multiAgentRuns.prId,
        prNumber: t.pullRequests.number,
        prTitle: t.pullRequests.title,
        repoId: t.pullRequests.repoId,
        ranAt: t.multiAgentRuns.ranAt,
      })
      .from(t.multiAgentRuns)
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.multiAgentRuns.prId))
      .where(and(eq(t.multiAgentRuns.workspaceId, workspaceId), eq(t.pullRequests.repoId, repoId)))
      .orderBy(desc(t.multiAgentRuns.ranAt), desc(t.multiAgentRuns.id))
      .limit(LIST_LIMIT);
  }

  async runStatuses(workspaceId: string, groupIds: string[]): Promise<RunStatusRow[]> {
    if (groupIds.length === 0) return [];
    const rows = await this.db
      .select({ groupId: t.agentRuns.multiAgentRunId, status: t.agentRuns.status })
      .from(t.agentRuns)
      .where(
        and(eq(t.agentRuns.workspaceId, workspaceId), inArray(t.agentRuns.multiAgentRunId, groupIds)),
      );
    return rows.flatMap((r) => (r.groupId ? [{ groupId: r.groupId, status: r.status }] : []));
  }

  async getHead(workspaceId: string, id: string): Promise<GroupHeadRow | null> {
    const [row] = await this.db
      .select({
        id: t.multiAgentRuns.id,
        prId: t.multiAgentRuns.prId,
        prNumber: t.pullRequests.number,
        prTitle: t.pullRequests.title,
        repoId: t.pullRequests.repoId,
        ranAt: t.multiAgentRuns.ranAt,
      })
      .from(t.multiAgentRuns)
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.multiAgentRuns.prId))
      .where(and(eq(t.multiAgentRuns.id, id), eq(t.multiAgentRuns.workspaceId, workspaceId)));
    return row ?? null;
  }

  /** Runs of one group in column order. Selects only `trace.config.agent`, never the whole trace. */
  async groupRuns(workspaceId: string, groupId: string): Promise<RunRow[]> {
    return this.db
      .select({
        runId: t.agentRuns.id,
        agentId: t.agentRuns.agentId,
        agentName: t.agents.name,
        traceAgent: sql<string | null>`${t.runTraces.trace}->'config'->>'agent'`,
        provider: t.agentRuns.provider,
        model: t.agentRuns.model,
        status: t.agentRuns.status,
        durationMs: t.agentRuns.durationMs,
        costUsd: t.agentRuns.costUsd,
        error: t.agentRuns.error,
        tokensIn: t.agentRuns.tokensIn,
        tokensOut: t.agentRuns.tokensOut,
        grounding: t.agentRuns.grounding,
        score: t.agentRuns.score,
        reviewId: t.reviews.id,
        verdict: t.reviews.verdict,
        summary: t.reviews.summary,
        reviewScore: t.reviews.score,
      })
      .from(t.agentRuns)
      .leftJoin(t.agents, eq(t.agents.id, t.agentRuns.agentId))
      .leftJoin(t.runTraces, eq(t.runTraces.runId, t.agentRuns.id))
      .leftJoin(t.reviews, and(eq(t.reviews.runId, t.agentRuns.id), eq(t.reviews.kind, 'review')))
      .where(
        and(eq(t.agentRuns.workspaceId, workspaceId), eq(t.agentRuns.multiAgentRunId, groupId)),
      )
      .orderBy(asc(t.agentRuns.ranAt), asc(t.agentRuns.id));
  }

  async findingsForReviews(reviewIds: string[]): Promise<FindingRow[]> {
    if (reviewIds.length === 0) return [];
    return this.db.select().from(t.findings).where(inArray(t.findings.reviewId, reviewIds));
  }

  async workspaceAgentIds(workspaceId: string): Promise<string[]> {
    const rows = await this.db
      .select({ id: t.agents.id })
      .from(t.agents)
      .where(eq(t.agents.workspaceId, workspaceId))
      .orderBy(asc(t.agents.name), asc(t.agents.id));
    return rows.map((r) => r.id);
  }

  /** Last ESTIMATE_SAMPLES `done` runs per agent, workspace-wide. */
  async estimateSamples(workspaceId: string): Promise<EstimateSample[]> {
    const ranked = this.db
      .select({
        agentId: t.agentRuns.agentId,
        durationMs: t.agentRuns.durationMs,
        costUsd: t.agentRuns.costUsd,
        rn: sql<number>`row_number() over (partition by ${t.agentRuns.agentId} order by ${t.agentRuns.ranAt} desc)`.as(
          'rn',
        ),
      })
      .from(t.agentRuns)
      .where(
        and(
          eq(t.agentRuns.workspaceId, workspaceId),
          eq(t.agentRuns.status, 'done'),
          sql`${t.agentRuns.agentId} is not null`,
        ),
      )
      .as('ranked');
    const rows = await this.db
      .select({ agentId: ranked.agentId, durationMs: ranked.durationMs, costUsd: ranked.costUsd })
      .from(ranked)
      .where(sql`${ranked.rn} <= ${ESTIMATE_SAMPLES}`);
    return rows.flatMap((r) =>
      r.agentId ? [{ agentId: r.agentId, durationMs: r.durationMs, costUsd: r.costUsd }] : [],
    );
  }
}
