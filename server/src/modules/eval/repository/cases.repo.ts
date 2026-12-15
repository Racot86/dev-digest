import { and, asc, desc, eq } from 'drizzle-orm';
import type { EvalCase } from '@devdigest/shared';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { FindingSource } from '../types.js';
import {
  caseRowToDto,
  DuplicateCaseError,
  isUnique,
  type CaseInsert,
  type CaseUpdate,
  type RunSnapshotInput,
} from './shared.js';

/** Eval case persistence (workspace-scoped). */

export class CasesRepo {
  constructor(private readonly db: Db) {}

  /** Read-only: the agent + its enabled linked skills (link order, then id); same scoping as the run snapshot. */
  async loadAgentConfig(ws: string, agentId: string): Promise<Pick<RunSnapshotInput, 'agent' | 'skills'> | null> {
    const [agent] = await this.db
      .select()
      .from(t.agents)
      .where(and(eq(t.agents.id, agentId), eq(t.agents.workspaceId, ws)));
    if (!agent) return null;
    const skills = await this.db
      .select({ id: t.skills.id, name: t.skills.name, version: t.skills.version, body: t.skills.body })
      .from(t.agentSkills)
      .innerJoin(t.skills, and(eq(t.skills.id, t.agentSkills.skillId), eq(t.skills.workspaceId, ws)))
      .where(and(eq(t.agentSkills.agentId, agentId), eq(t.skills.enabled, true)))
      .orderBy(asc(t.agentSkills.order), asc(t.skills.id));
    return { agent, skills };
  }

  async insertCase(c: CaseInsert): Promise<EvalCase> {
    const b = c.body;
    try {
      const [row] = await this.db
        .insert(t.evalCases)
        .values({
          workspaceId: c.workspaceId,
          ownerKind: 'agent',
          ownerId: c.agentId,
          agentId: c.agentId,
          name: b.name,
          expectationKind: b.expectation_kind,
          file: b.file,
          startLine: b.start_line,
          endLine: b.end_line,
          severity: b.severity ?? null,
          category: b.category ?? null,
          notes: b.notes ?? null,
          status: b.status,
          inputDiff: c.input.diff,
          inputFiles: c.input.files,
          inputMeta: c.input.meta,
          sourceKind: c.provenance ? 'finding' : 'manual',
          sourceFindingId: c.provenance?.sourceFindingId ?? null,
          sourcePrId: c.provenance?.sourcePrId ?? null,
          sourceHeadSha: c.provenance?.sourceHeadSha ?? null,
        })
        .returning();
      return caseRowToDto(row!);
    } catch (e) {
      if (c.provenance && isUnique(e, 'eval_cases_agent_source_finding_uq')) {
        const existing = await this.findCaseBySourceFinding(
          c.workspaceId,
          c.agentId,
          c.provenance.sourceFindingId,
        );
        if (existing) throw new DuplicateCaseError(existing.id);
      }
      throw e;
    }
  }

  async findCaseBySourceFinding(ws: string, agentId: string, findingId: string): Promise<EvalCase | null> {
    const [row] = await this.db
      .select()
      .from(t.evalCases)
      .where(
        and(
          eq(t.evalCases.workspaceId, ws),
          eq(t.evalCases.agentId, agentId),
          eq(t.evalCases.sourceFindingId, findingId),
        ),
      );
    return row ? caseRowToDto(row) : null;
  }

  async getCase(ws: string, id: string): Promise<EvalCase | null> {
    const [row] = await this.db
      .select()
      .from(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, ws), eq(t.evalCases.id, id)));
    return row ? caseRowToDto(row) : null;
  }

  /** Cases of an agent with `last_outcome` taken from the latest DONE run. */
  async listCases(ws: string, agentId: string): Promise<EvalCase[]> {
    const rows = await this.db
      .select()
      .from(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, ws), eq(t.evalCases.agentId, agentId)))
      .orderBy(asc(t.evalCases.createdAt), asc(t.evalCases.id));
    if (rows.length === 0) return [];
    const [latest] = await this.db
      .select({ id: t.evalSuiteRuns.id })
      .from(t.evalSuiteRuns)
      .where(
        and(
          eq(t.evalSuiteRuns.workspaceId, ws),
          eq(t.evalSuiteRuns.agentId, agentId),
          eq(t.evalSuiteRuns.status, 'done'),
        ),
      )
      .orderBy(desc(t.evalSuiteRuns.finishedAt), desc(t.evalSuiteRuns.id))
      .limit(1);
    const outcomes = new Map<string, EvalCase['last_outcome']>();
    if (latest) {
      const res = await this.db
        .select({
          frozen: t.evalCaseResults.frozenCaseId,
          errored: t.evalCaseResults.errored,
          passed: t.evalCaseResults.passed,
          matchedIds: t.evalCaseResults.matchedFindingIds,
          caseSnapshot: t.evalCaseResults.caseSnapshot,
        })
        .from(t.evalCaseResults)
        .where(eq(t.evalCaseResults.runId, latest.id));
      for (const r of res) {
        const kind = (r.caseSnapshot as { expectation_kind?: string } | null)?.expectation_kind;
        outcomes.set(r.frozen, {
          outcome: r.errored ? 'errored' : r.passed ? 'passed' : 'failed',
          run_id: latest.id,
          expected: kind === 'must_find' ? 1 : 0,
          got: Array.isArray(r.matchedIds) ? r.matchedIds.length : 0,
        });
      }
    }
    return rows.map((r) => caseRowToDto(r, outcomes.get(r.id) ?? { outcome: 'never_run', run_id: null, expected: 0, got: 0 }));
  }

  async updateCase(ws: string, id: string, patch: CaseUpdate): Promise<EvalCase | null> {
    const set: Partial<typeof t.evalCases.$inferInsert> = { updatedAt: new Date() };
    if (patch.name !== undefined) set.name = patch.name;
    if (patch.expectation_kind !== undefined) set.expectationKind = patch.expectation_kind;
    if (patch.file !== undefined) set.file = patch.file;
    if (patch.start_line !== undefined) set.startLine = patch.start_line;
    if (patch.end_line !== undefined) set.endLine = patch.end_line;
    if (patch.severity !== undefined) set.severity = patch.severity;
    if (patch.category !== undefined) set.category = patch.category;
    if (patch.notes !== undefined) set.notes = patch.notes;
    if (patch.status !== undefined) set.status = patch.status;
    const [row] = await this.db
      .update(t.evalCases)
      .set(set)
      .where(and(eq(t.evalCases.workspaceId, ws), eq(t.evalCases.id, id)))
      .returning();
    return row ? caseRowToDto(row) : null;
  }

  async deleteCase(ws: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, ws), eq(t.evalCases.id, id)))
      .returning({ id: t.evalCases.id });
    return rows.length > 0;
  }

  /** Workspace-scoped finding -> review -> PR -> repo -> pr_files, plus the finding's decision. */
  async loadFindingSource(ws: string, findingId: string): Promise<FindingSource | null> {
    const [row] = await this.db
      .select({ f: t.findings, pr: t.pullRequests, repoFullName: t.repos.fullName })
      .from(t.findings)
      .innerJoin(t.reviews, and(eq(t.reviews.id, t.findings.reviewId), eq(t.reviews.workspaceId, ws)))
      .innerJoin(t.pullRequests, and(eq(t.pullRequests.id, t.reviews.prId), eq(t.pullRequests.workspaceId, ws)))
      .innerJoin(t.repos, and(eq(t.repos.id, t.pullRequests.repoId), eq(t.repos.workspaceId, ws)))
      .where(eq(t.findings.id, findingId));
    if (!row) return null;
    const files = await this.db
      .select({
        path: t.prFiles.path,
        additions: t.prFiles.additions,
        deletions: t.prFiles.deletions,
        patch: t.prFiles.patch,
      })
      .from(t.prFiles)
      .where(eq(t.prFiles.prId, row.pr.id))
      .orderBy(asc(t.prFiles.path));
    const { f, pr } = row;
    return {
      finding: {
        id: f.id,
        file: f.file,
        start_line: f.startLine,
        end_line: f.endLine,
        severity: f.severity as FindingSource['finding']['severity'],
        category: f.category as FindingSource['finding']['category'],
        title: f.title,
      },
      decision: f.acceptedAt ? 'accepted' : f.dismissedAt ? 'dismissed' : 'pending',
      pr: {
        id: pr.id,
        number: pr.number,
        title: pr.title,
        body: pr.body,
        headSha: pr.headSha,
        lastReviewedSha: pr.lastReviewedSha,
      },
      repoFullName: row.repoFullName,
      files,
    };
  }
}
