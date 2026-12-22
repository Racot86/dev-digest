import { and, asc, desc, eq, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { agents, ciInstallations, ciRuns, memory, repos } from '../../db/schema.js';
import type { MemoryExportRow } from './memory-export.js';

export type InstallationRow = typeof ciInstallations.$inferSelect;
export interface LastRunRow {
  status: string | null;
  ranAt: Date | null;
  githubUrl: string | null;
}

export interface InstallationSnapshot {
  agentVersion: number;
  ciFailOn: string;
  workflowVersion: number;
  runnerSha256: string;
  triggers: string[];
  postAs: string;
  branch: string | null;
  prUrl: string | null;
}

/** Infrastructure: the only place the export task touches `db/schema`. All reads are workspace-scoped. */
export class InstallationsRepository {
  constructor(private db: Db) {}

  /** Memory rows for the export: this repo's studio-repo rows + the workspace's global rows. */
  async memoryForExport(workspaceId: string, repoFullName: string): Promise<MemoryExportRow[]> {
    const rows = await this.db
      .select({
        kind: memory.kind,
        content: memory.content,
        confidence: memory.confidence,
        createdAt: memory.createdAt,
      })
      .from(memory)
      .leftJoin(repos, eq(memory.repoId, repos.id))
      .where(
        and(
          eq(memory.workspaceId, workspaceId),
          or(
            eq(memory.scope, 'global'),
            and(
              eq(memory.scope, 'repo'),
              sql`lower(${repos.fullName}) = ${repoFullName.toLowerCase()}`,
            ),
          ),
        ),
      )
      .orderBy(asc(memory.createdAt));
    return rows;
  }

  /** Installation of another agent on the same repo (case-insensitive), within the workspace. */
  async findOtherAgentOnRepo(
    workspaceId: string,
    agentId: string,
    repo: string,
  ): Promise<{ agentName: string } | undefined> {
    const [row] = await this.db
      .select({ agentId: ciInstallations.agentId, agentName: agents.name })
      .from(ciInstallations)
      .innerJoin(agents, eq(agents.id, ciInstallations.agentId))
      .where(
        and(
          eq(agents.workspaceId, workspaceId),
          sql`lower(${ciInstallations.repo}) = ${repo.toLowerCase()}`,
          sql`${ciInstallations.agentId} <> ${agentId}`,
        ),
      )
      .limit(1);
    return row ? { agentName: row.agentName } : undefined;
  }

  async findForAgentRepo(agentId: string, repo: string): Promise<InstallationRow | undefined> {
    const [row] = await this.db
      .select()
      .from(ciInstallations)
      .where(
        and(
          eq(ciInstallations.agentId, agentId),
          sql`lower(${ciInstallations.repo}) = ${repo.toLowerCase()}`,
        ),
      )
      .limit(1);
    return row;
  }

  /** Create or update the single installation for (agent, repo). */
  async upsert(agentId: string, repo: string, snap: InstallationSnapshot): Promise<InstallationRow> {
    const values = {
      targetType: 'gha' as const,
      agentVersion: snap.agentVersion,
      ciFailOn: snap.ciFailOn,
      workflowVersion: snap.workflowVersion,
      runnerSha256: snap.runnerSha256,
      triggers: snap.triggers,
      postAs: snap.postAs,
      branch: snap.branch,
      prUrl: snap.prUrl,
      updatedAt: new Date(),
    };
    const existing = await this.findForAgentRepo(agentId, repo);
    if (existing) {
      const [row] = await this.db
        .update(ciInstallations)
        .set({ ...values, repo, installedAt: new Date() })
        .where(eq(ciInstallations.id, existing.id))
        .returning();
      return row!;
    }
    const [row] = await this.db
      .insert(ciInstallations)
      .values({ agentId, repo, ...values })
      .onConflictDoUpdate({
        target: [ciInstallations.agentId, ciInstallations.repo],
        set: { ...values, installedAt: new Date() },
      })
      .returning();
    return row!;
  }

  /** Installations of an agent (the caller has already proven the agent is in the workspace). */
  async listForAgent(agentId: string): Promise<InstallationRow[]> {
    return this.db
      .select()
      .from(ciInstallations)
      .where(eq(ciInstallations.agentId, agentId))
      .orderBy(desc(ciInstallations.installedAt));
  }

  async lastRun(installationId: string): Promise<LastRunRow | undefined> {
    const [row] = await this.db
      .select({ status: ciRuns.status, ranAt: ciRuns.ranAt, githubUrl: ciRuns.githubUrl })
      .from(ciRuns)
      .where(eq(ciRuns.ciInstallationId, installationId))
      .orderBy(sql`${ciRuns.ranAt} desc nulls last`)
      .limit(1);
    return row;
  }
}
