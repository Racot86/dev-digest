import { and, asc, desc, eq, isNotNull, sql } from 'drizzle-orm';
import type {
  EvalAgentConfigSnapshot,
  EvalAgentSummary,
  EvalDashboard,
  EvalRun,
  EvalRunDetail,
  EvalRunResult,
  EvalTrendPoint,
} from '@devdigest/shared';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import { DASHBOARD_RECENT_RUNS, SPARKLINE_POINTS, TREND_POINTS } from '../constants.js';
import { fetchRunStatus, isComplete, lightSelect, runRowToDto, stripDiff } from './shared.js';

/** Read models: run detail/results, summary, trend and dashboard. */

export class ReadsRepo {
  constructor(private readonly db: Db) {}

  /** Full run: light columns + snapshots with `input.diff` stripped + results. */
  async getRunDetail(ws: string, id: string): Promise<EvalRunDetail | null> {
    const light = await fetchRunStatus(this.db, ws, id);
    if (!light) return null;
    const [heavy] = await this.db
      .select({
        cfg: t.evalSuiteRuns.agentConfigSnapshot,
        cases: t.evalSuiteRuns.casesSnapshot,
      })
      .from(t.evalSuiteRuns)
      .where(eq(t.evalSuiteRuns.id, id));
    const cases = Array.isArray(heavy?.cases) ? (heavy!.cases as unknown[]).map(stripDiff) : [];
    return {
      ...light,
      agent_config_snapshot: heavy!.cfg as EvalAgentConfigSnapshot,
      cases_snapshot: cases,
      results: await this.listResults(id),
    };
  }

  /** Results of a run with `case_deleted` (live case no longer exists). */
  async listResults(runId: string): Promise<EvalRunResult[]> {
    const rows = await this.db
      .select({ r: t.evalCaseResults, liveId: t.evalCases.id })
      .from(t.evalCaseResults)
      .leftJoin(t.evalCases, eq(t.evalCases.id, t.evalCaseResults.frozenCaseId))
      .where(eq(t.evalCaseResults.runId, runId))
      .orderBy(asc(t.evalCaseResults.createdAt), asc(t.evalCaseResults.frozenCaseId));
    return rows.map(({ r, liveId }) => ({
      id: r.id,
      frozen_case_id: r.frozenCaseId,
      case_deleted: liveId === null,
      case_snapshot: stripDiff(r.caseSnapshot),
      kept_findings: (r.keptFindings as EvalRunResult['kept_findings']) ?? [],
      dropped_findings: (r.droppedFindings as EvalRunResult['dropped_findings']) ?? [],
      matched: r.matched ?? false,
      matched_finding_ids: (r.matchedFindingIds as string[]) ?? [],
      false_positive_count: r.falsePositiveCount,
      duplicate_count: r.duplicateCount,
      unlabelled_count: r.unlabelledCount,
      citation_valid_count: r.citationValidCount,
      citation_invalid_count: r.citationInvalidCount,
      passed: r.passed ?? false,
      errored: r.errored,
      error: r.error,
      cost_usd: r.costUsd,
      tokens_in: r.tokensIn ?? 0,
      tokens_out: r.tokensOut ?? 0,
      duration_ms: r.durationMs ?? 0,
    }));
  }

  // ============================ summary / dashboard ============================

  async latestDone(ws: string, agentId: string): Promise<EvalRun | null> {
    const [row] = await lightSelect(this.db)
      .where(
        and(
          eq(t.evalSuiteRuns.workspaceId, ws),
          eq(t.evalSuiteRuns.agentId, agentId),
          eq(t.evalSuiteRuns.status, 'done'),
        ),
      )
      .orderBy(desc(t.evalSuiteRuns.finishedAt), desc(t.evalSuiteRuns.id))
      .limit(1);
    return row ? runRowToDto(row) : null;
  }

  /**
   * The newest DONE run of the agent with the same dataset_version that finished strictly before
   * run `beforeRunId` (compared in SQL, so timestamp precision is never lost in JS).
   */
  async previousSameDatasetDone(
    ws: string,
    agentId: string,
    beforeRunId: string,
    datasetVersion: string,
  ): Promise<EvalRun | null> {
    const [row] = await lightSelect(this.db)
      .where(
        and(
          eq(t.evalSuiteRuns.workspaceId, ws),
          eq(t.evalSuiteRuns.agentId, agentId),
          eq(t.evalSuiteRuns.status, 'done'),
          eq(t.evalSuiteRuns.datasetVersion, datasetVersion),
          sql`${t.evalSuiteRuns.id} <> ${beforeRunId}`,
          sql`${t.evalSuiteRuns.finishedAt} < (select finished_at from eval_suite_runs where id = ${beforeRunId})`,
        ),
      )
      .orderBy(desc(t.evalSuiteRuns.finishedAt), desc(t.evalSuiteRuns.id))
      .limit(1);
    return row ? runRowToDto(row) : null;
  }

  /** Newest `limit` done runs of an agent as trend points, oldest first. */
  async trend(ws: string, agentId: string, limit = TREND_POINTS): Promise<EvalTrendPoint[]> {
    const rows = await lightSelect(this.db)
      .where(
        and(
          eq(t.evalSuiteRuns.workspaceId, ws),
          eq(t.evalSuiteRuns.agentId, agentId),
          eq(t.evalSuiteRuns.status, 'done'),
          isNotNull(t.evalSuiteRuns.finishedAt),
        ),
      )
      .orderBy(desc(t.evalSuiteRuns.finishedAt), desc(t.evalSuiteRuns.id))
      .limit(limit);
    return rows.reverse().map((r) => ({
      run_id: r.id,
      finished_at: r.finishedAt!.toISOString(),
      recall: r.recall,
      precision: r.precision,
      grounding_pass_rate: r.groundingPassRate,
      model: r.model ?? '',
      provider: r.provider ?? '',
      prompt_version: r.promptVersion ?? '',
      agent_version: Number(r.agentVersion ?? 0),
      dataset_version: r.datasetVersion ?? '',
      cost_usd: r.costUsd,
      trials: r.trials,
    }));
  }

  /** Convenience for the `eval-summary` route. */
  async summary(ws: string, agentId: string): Promise<EvalAgentSummary> {
    const latest = await this.latestDone(ws, agentId);
    const previous = latest
      ? await this.previousSameDatasetDone(ws, agentId, latest.id, latest.dataset_version)
      : null;
    return { latest_done: latest, previous_same_dataset_done: previous, trend: await this.trend(ws, agentId) };
  }

  /** Agents with >= 1 case or run; latest run and latest done run are separate queries. */
  async dashboard(ws: string): Promise<EvalDashboard> {
    const agents = await this.db
      .select({ id: t.agents.id, name: t.agents.name, model: t.agents.model })
      .from(t.agents)
      .where(
        and(
          eq(t.agents.workspaceId, ws),
          sql`(exists (select 1 from eval_cases c where c.agent_id = ${t.agents.id} and c.workspace_id = ${ws})
            or exists (select 1 from eval_suite_runs r where r.agent_id = ${t.agents.id} and r.workspace_id = ${ws}))`,
        ),
      )
      .orderBy(asc(t.agents.name), asc(t.agents.id));
    const counts = await this.db
      .select({ agentId: t.evalCases.agentId, n: sql<number>`count(*)::int` })
      .from(t.evalCases)
      .where(and(eq(t.evalCases.workspaceId, ws), isComplete))
      .groupBy(t.evalCases.agentId);
    const active = new Map(counts.map((c) => [c.agentId, c.n]));

    const out = await Promise.all(
      agents.map(async (a) => {
        const base = [eq(t.evalSuiteRuns.workspaceId, ws), eq(t.evalSuiteRuns.agentId, a.id)];
        const [latestRun] = await lightSelect(this.db)
          .where(and(...base))
          .orderBy(desc(t.evalSuiteRuns.startedAt), desc(t.evalSuiteRuns.id))
          .limit(1);
        const [latestDone] = await lightSelect(this.db)
          .where(and(...base, eq(t.evalSuiteRuns.status, 'done')))
          .orderBy(desc(t.evalSuiteRuns.finishedAt), desc(t.evalSuiteRuns.id))
          .limit(1);
        const spark = await lightSelect(this.db)
          .where(and(...base, eq(t.evalSuiteRuns.status, 'done'), isNotNull(t.evalSuiteRuns.finishedAt)))
          .orderBy(desc(t.evalSuiteRuns.finishedAt), desc(t.evalSuiteRuns.id))
          .limit(SPARKLINE_POINTS);
        return {
          agent_id: a.id,
          name: a.name,
          model: a.model,
          cases_active: active.get(a.id) ?? 0,
          latest_run: latestRun ? runRowToDto(latestRun) : null,
          latest_done: latestDone ? runRowToDto(latestDone) : null,
          sparkline: spark.reverse().map((r) => ({
            recall: r.recall,
            precision: r.precision,
            grounding_pass_rate: r.groundingPassRate,
            dataset_version: r.datasetVersion ?? '',
            finished_at: r.finishedAt!.toISOString(),
          })),
        };
      }),
    );

    const recent = await lightSelect(this.db)
      .where(eq(t.evalSuiteRuns.workspaceId, ws))
      .orderBy(desc(t.evalSuiteRuns.startedAt), desc(t.evalSuiteRuns.id))
      .limit(DASHBOARD_RECENT_RUNS);
    return { agents: out, recent_runs: recent.map(runRowToDto) };
  }
}
