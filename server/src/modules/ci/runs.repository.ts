import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { CiRun, CiRunsQuery } from '@devdigest/shared';
import { CI_RUNS_LIST_MAX } from './constants.js';

/** An installation joined to its agent, as needed by the pull-based sync. */
export interface SyncInstallation {
  id: string;
  agentId: string;
  repo: string;
  agentModel: string;
}

/** Everything persisted for one ingested run (accepted or failed). */
export interface PersistRun {
  workspaceId: string;
  installationId: string;
  agentId: string;
  repo: string;
  githubRunId: number;
  runAttempt: number;
  headSha: string;
  prNumber: number | null;
  ranAt: Date;
  githubUrl: string;
  status: 'blocked' | 'no_findings' | 'succeeded' | 'failed';
  findingsCount: number | null;
  critical: number | null;
  warning: number | null;
  suggestion: number | null;
  gateTriggered: boolean | null;
  costUsd: number | null;
  durationMs: number | null;
  model: string | null;
  blockers: number | null;
  error: string | null;
}

/** Infrastructure: the only place the ci module touches `ci_runs` / `agent_runs`. */
export class RunsRepository {
  constructor(private readonly db: Db) {}

  async agentInWorkspace(workspaceId: string, agentId: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: t.agents.id })
      .from(t.agents)
      .where(and(eq(t.agents.id, agentId), eq(t.agents.workspaceId, workspaceId)))
      .limit(1);
    return rows.length > 0;
  }

  async listInstallationsForSync(workspaceId: string, agentId?: string): Promise<SyncInstallation[]> {
    const where = agentId
      ? and(eq(t.agents.workspaceId, workspaceId), eq(t.ciInstallations.agentId, agentId))
      : eq(t.agents.workspaceId, workspaceId);
    return this.db
      .select({
        id: t.ciInstallations.id,
        agentId: t.ciInstallations.agentId,
        repo: t.ciInstallations.repo,
        agentModel: t.agents.model,
      })
      .from(t.ciInstallations)
      .innerJoin(t.agents, eq(t.agents.id, t.ciInstallations.agentId))
      .where(where);
  }

  /** Keys `"<runId>:<attempt>"` this workspace already stored for this repo among the given run ids. */
  async knownRunKeys(workspaceId: string, repo: string, githubRunIds: number[]): Promise<Set<string>> {
    if (githubRunIds.length === 0) return new Set();
    const rows = await this.db
      .select({ id: t.ciRuns.githubRunId, attempt: t.ciRuns.runAttempt })
      .from(t.ciRuns)
      .where(
        and(
          eq(t.ciRuns.workspaceId, workspaceId),
          eq(t.ciRuns.repo, repo),
          inArray(t.ciRuns.githubRunId, githubRunIds),
        ),
      );
    return new Set(rows.map((r) => `${r.id}:${r.attempt}`));
  }

  /**
   * Insert `ci_runs` + `agent_runs` atomically. The unique index makes a concurrent duplicate a
   * no-op. Returns true when a new row was stored.
   */
  async persist(p: PersistRun): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [ci] = await tx
        .insert(t.ciRuns)
        .values({
          ciInstallationId: p.installationId,
          workspaceId: p.workspaceId,
          prNumber: p.prNumber,
          ranAt: p.ranAt,
          status: p.status,
          findingsCount: p.findingsCount,
          costUsd: p.costUsd,
          githubUrl: p.githubUrl,
          source: 'ci',
          repo: p.repo,
          headSha: p.headSha,
          githubRunId: p.githubRunId,
          runAttempt: p.runAttempt,
          critical: p.critical,
          warning: p.warning,
          suggestion: p.suggestion,
          gateTriggered: p.gateTriggered,
        })
        .onConflictDoNothing({
          target: [t.ciRuns.workspaceId, t.ciRuns.repo, t.ciRuns.githubRunId, t.ciRuns.runAttempt],
        })
        .returning({ id: t.ciRuns.id });
      if (!ci) return false;
      const [run] = await tx
        .insert(t.agentRuns)
        .values({
          workspaceId: p.workspaceId,
          agentId: p.agentId,
          ranAt: p.ranAt,
          provider: 'openrouter',
          model: p.model,
          durationMs: p.durationMs,
          costUsd: p.costUsd,
          status: p.status === 'failed' ? 'failed' : 'done',
          error: p.error,
          source: 'ci',
          findingsCount: p.findingsCount,
          blockers: p.blockers,
        })
        .returning({ id: t.agentRuns.id });
      await tx.update(t.ciRuns).set({ agentRunId: run!.id }).where(eq(t.ciRuns.id, ci.id));
      return true;
    });
  }

  async listRuns(workspaceId: string, q: CiRunsQuery): Promise<CiRun[]> {
    const conds = [eq(t.ciRuns.workspaceId, workspaceId)];
    if (q.agent_id) conds.push(eq(t.agentRuns.agentId, q.agent_id));
    if (q.repo) conds.push(sql`lower(${t.ciRuns.repo}) = ${q.repo.toLowerCase()}`);
    if (q.status) conds.push(eq(t.ciRuns.status, q.status));
    const rows = await this.db
      .select({ c: t.ciRuns, durationMs: t.agentRuns.durationMs, agentId: t.agentRuns.agentId, agentName: t.agents.name })
      .from(t.ciRuns)
      .leftJoin(t.agentRuns, eq(t.agentRuns.id, t.ciRuns.agentRunId))
      .leftJoin(t.agents, eq(t.agents.id, t.agentRuns.agentId))
      .where(and(...conds))
      .orderBy(sql`${t.ciRuns.ranAt} desc nulls last`, desc(t.ciRuns.id))
      .limit(Math.min(q.limit, CI_RUNS_LIST_MAX));
    return rows.map(({ c, durationMs, agentId, agentName }) => ({
      id: c.id,
      ci_installation_id: c.ciInstallationId,
      pr_number: c.prNumber,
      ran_at: c.ranAt ? c.ranAt.toISOString() : null,
      status: c.status,
      findings_count: c.findingsCount,
      cost_usd: c.costUsd,
      github_url: c.githubUrl,
      source: c.source,
      agent: agentName ?? null,
      duration_s: durationMs == null ? null : durationMs / 1000,
      repo: c.repo,
      head_sha: c.headSha,
      agent_id: agentId ?? null,
      agent_run_id: c.agentRunId,
      github_run_id: c.githubRunId,
      run_attempt: c.runAttempt,
      critical: c.critical,
      warning: c.warning,
      suggestion: c.suggestion,
      gate_triggered: c.gateTriggered,
    }));
  }
}
