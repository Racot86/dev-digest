import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { EvalRun, EvalRunPage, EvalRunResult } from '@devdigest/shared';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import { AppError, NotFoundError } from '../../../platform/errors.js';
import { INTERRUPTED_ERROR } from '../constants.js';
import {
  ActiveRunExistsError,
  caseRowToDto,
  fetchRunStatus,
  isComplete,
  isUnique,
  lightSelect,
  pgErr,
  runRowToDto,
  stripDiff,
  type RunFinish,
  type RunSnapshotInput,
  type RunSnapshotValues,
  type Tx,
} from './shared.js';

/** Eval run lifecycle persistence: snapshot-and-create, progress, finish/fail, status and paging. */

export class RunsRepo {
  constructor(private readonly db: Db) {}

  // ============================ runs ============================

  /**
   * One REPEATABLE READ transaction reads agent + enabled linked skills (workspace-scoped joins,
   * order: link order then skill id) + active complete cases (by id, <= `caseLimit`), calls
   * `build` to compute snapshots/hashes, then inserts the run. An active-run unique violation
   * becomes `ActiveRunExistsError`. Throwing in `build` rolls everything back.
   */
  async createRunWithSnapshot(
    ws: string,
    agentId: string,
    build: (snap: RunSnapshotInput) => RunSnapshotValues,
    caseLimit = 101,
  ): Promise<EvalRun> {
    let runId: string;
    try {
      runId = await this.db.transaction(
        async (tx: Tx) => {
          const [agent] = await tx
            .select()
            .from(t.agents)
            .where(and(eq(t.agents.id, agentId), eq(t.agents.workspaceId, ws)));
          if (!agent) throw new NotFoundError('Agent not found');
          const skills = await tx
            .select({ id: t.skills.id, name: t.skills.name, version: t.skills.version, body: t.skills.body })
            .from(t.agentSkills)
            .innerJoin(t.skills, and(eq(t.skills.id, t.agentSkills.skillId), eq(t.skills.workspaceId, ws)))
            .where(and(eq(t.agentSkills.agentId, agentId), eq(t.skills.enabled, true)))
            .orderBy(asc(t.agentSkills.order), asc(t.skills.id));
          const caseRows = await tx
            .select()
            .from(t.evalCases)
            .where(and(eq(t.evalCases.workspaceId, ws), eq(t.evalCases.agentId, agentId), isComplete))
            .orderBy(asc(t.evalCases.id))
            .limit(caseLimit);
          const v = build({ agent, skills, cases: caseRows.map((r) => caseRowToDto(r)) });
          const [run] = await tx
            .insert(t.evalSuiteRuns)
            .values({
              workspaceId: ws,
              agentId,
              status: 'queued',
              provider: v.provider,
              model: v.model,
              promptVersion: v.promptVersion,
              agentVersion: String(v.agentVersion),
              datasetVersion: v.datasetVersion,
              agentConfigSnapshot: v.agentConfigSnapshot,
              casesSnapshot: v.casesSnapshot,
              caseCount: v.caseCount,
              trials: v.trials ?? 1,
            })
            .returning({ id: t.evalSuiteRuns.id });
          return run!.id;
        },
        { isolationLevel: 'repeatable read' },
      );
    } catch (e) {
      if (isUnique(e, 'eval_suite_runs_one_active_per_agent_uq')) {
        const [active] = await this.db
          .select({ id: t.evalSuiteRuns.id })
          .from(t.evalSuiteRuns)
          .where(
            and(
              eq(t.evalSuiteRuns.agentId, agentId),
              eq(t.evalSuiteRuns.workspaceId, ws),
              inArray(t.evalSuiteRuns.status, ['queued', 'running']),
            ),
          );
        if (active) throw new ActiveRunExistsError(active.id);
      }
      throw e;
    }
    const run = await this.getRunStatus(ws, runId);
    return run!;
  }

  async markRunning(runId: string): Promise<void> {
    await this.db
      .update(t.evalSuiteRuns)
      .set({ status: 'running' })
      .where(and(eq(t.evalSuiteRuns.id, runId), eq(t.evalSuiteRuns.status, 'queued')));
  }

  /** Insert the (run_id, frozen_case_id) result AND bump progress in one transaction; idempotent. */
  async recordCaseResult(runId: string, r: EvalRunResult): Promise<boolean> {
    return this.db.transaction(async (tx: Tx) => {
      const ins = await tx
        .insert(t.evalCaseResults)
        .values({
          runId,
          frozenCaseId: r.frozen_case_id,
          caseSnapshot: stripDiff(r.case_snapshot),
          keptFindings: r.kept_findings,
          droppedFindings: r.dropped_findings,
          matched: r.matched,
          matchedFindingIds: r.matched_finding_ids,
          falsePositiveCount: r.false_positive_count,
          duplicateCount: r.duplicate_count,
          unlabelledCount: r.unlabelled_count,
          citationValidCount: r.citation_valid_count,
          citationInvalidCount: r.citation_invalid_count,
          passed: r.passed,
          errored: r.errored,
          error: r.error ?? null,
          costUsd: r.cost_usd,
          tokensIn: r.tokens_in,
          tokensOut: r.tokens_out,
          durationMs: r.duration_ms,
        })
        .onConflictDoNothing({ target: [t.evalCaseResults.runId, t.evalCaseResults.frozenCaseId] })
        .returning({ id: t.evalCaseResults.id });
      if (ins.length === 0) return false;
      await tx
        .update(t.evalSuiteRuns)
        .set({ progressDone: sql`${t.evalSuiteRuns.progressDone} + 1` })
        .where(eq(t.evalSuiteRuns.id, runId));
      return true;
    });
  }

  async finishRun(runId: string, f: RunFinish): Promise<void> {
    const m = f.metrics;
    await this.db
      .update(t.evalSuiteRuns)
      .set({
        status: f.status,
        recall: m?.recall ?? null,
        precision: m?.precision ?? null,
        groundingPassRate: m?.grounding_pass_rate ?? null,
        invalidCitationCount: m?.invalid_citation_count ?? null,
        truePositives: m?.true_positives ?? null,
        falsePositives: m?.false_positives ?? null,
        unlabelledFindings: m?.unlabelled_findings ?? null,
        duplicateFindings: m?.duplicate_findings ?? null,
        casesPassed: m?.cases_passed ?? null,
        casesTotal: m?.cases_total ?? null,
        casesErrored: m?.cases_errored ?? null,
        costUsd: f.costUsd,
        tokensIn: f.tokensIn,
        tokensOut: f.tokensOut,
        durationMs: f.durationMs,
        error: f.error ?? null,
        finishedAt: new Date(),
      })
      .where(and(eq(t.evalSuiteRuns.id, runId), inArray(t.evalSuiteRuns.status, ['queued', 'running'])));
  }

  async failRun(runId: string, error: string): Promise<void> {
    await this.db
      .update(t.evalSuiteRuns)
      .set({ status: 'failed', error, finishedAt: new Date() })
      .where(and(eq(t.evalSuiteRuns.id, runId), inArray(t.evalSuiteRuns.status, ['queued', 'running'])));
  }

  /** AC-68: boot recovery. Returns the number of runs marked failed. */
  async failInterrupted(): Promise<number> {
    const rows = await this.db
      .update(t.evalSuiteRuns)
      .set({ status: 'failed', error: INTERRUPTED_ERROR, finishedAt: new Date() })
      .where(inArray(t.evalSuiteRuns.status, ['queued', 'running']))
      .returning({ id: t.evalSuiteRuns.id });
    return rows.length;
  }


  /** Light projection (no snapshots, no results); used for polling. */
  async getRunStatus(ws: string, id: string): Promise<EvalRun | null> {
    const [row] = await lightSelect(this.db).where(
      and(eq(t.evalSuiteRuns.id, id), eq(t.evalSuiteRuns.workspaceId, ws)),
    );
    return row ? runRowToDto(row) : null;
  }

  /** Keyset page over (started_at, id) desc. Cursor is opaque `<timestamptz text>|<uuid>`. */
  async listRuns(ws: string, agentId: string, cursor?: string | null, limit = 20): Promise<EvalRunPage> {
    const conds = [eq(t.evalSuiteRuns.workspaceId, ws), eq(t.evalSuiteRuns.agentId, agentId)];
    if (cursor) {
      const [ts, id] = cursor.split('|');
      if (!ts || !id) throw new AppError('invalid_cursor', 'Invalid cursor', 422);
      conds.push(
        sql`(${t.evalSuiteRuns.startedAt}, ${t.evalSuiteRuns.id}) < (${ts}::timestamptz, ${id}::uuid)`,
      );
    }
    let rows;
    try {
      rows = await lightSelect(this.db)
        .where(and(...conds))
        .orderBy(desc(t.evalSuiteRuns.startedAt), desc(t.evalSuiteRuns.id))
        .limit(limit + 1);
    } catch (e) {
      // Class 22 = data exception (bad timestamp/uuid literal): a client error, never leak the SQL.
      if (cursor && pgErr(e).code?.startsWith('22')) throw new AppError('invalid_cursor', 'Invalid cursor', 422);
      throw e;
    }
    const page = rows.slice(0, limit);
    let next: string | null = null;
    if (rows.length > limit) {
      const last = page[page.length - 1]!;
      const [c] = await this.db
        .select({ ts: sql<string>`${t.evalSuiteRuns.startedAt}::text` })
        .from(t.evalSuiteRuns)
        .where(eq(t.evalSuiteRuns.id, last.id));
      next = `${c!.ts}|${last.id}`;
    }
    return { items: page.map(runRowToDto), next_cursor: next };
  }
}
