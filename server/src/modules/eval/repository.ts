import type {
  EvalAgentSummary,
  EvalCase,
  EvalDashboard,
  EvalRun,
  EvalRunDetail,
  EvalRunPage,
  EvalRunResult,
  EvalTrendPoint,
} from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import { TREND_POINTS } from './constants.js';
import type { EvalExecutorRepo, FindingSource } from './types.js';
import { CasesRepo } from './repository/cases.repo.js';
import { ReadsRepo } from './repository/reads.repo.js';
import {
  type CaseInsert,
  type CaseUpdate,
  type RunFinish,
  type RunSnapshotInput,
  type RunSnapshotValues,
} from './repository/shared.js';
import { RunsRepo } from './repository/runs.repo.js';

/**
 * Eval data access facade. The real queries live in `repository/{cases,runs,reads}.repo.ts`
 * (the ONLY eval files touching `db/schema`); this class keeps the single public API.
 * Every method is workspace-scoped (or keyed by an id already resolved inside a scoped call).
 */

export { ActiveRunExistsError, DuplicateCaseError, runRowToDto } from './repository/shared.js';
export type { CaseInsert, CaseUpdate, RunFinish, RunSnapshotInput, RunSnapshotValues, RunLightRow } from './repository/shared.js';

export class EvalRepository implements EvalExecutorRepo {
  private readonly cases: CasesRepo;
  private readonly runs: RunsRepo;
  private readonly reads: ReadsRepo;

  constructor(db: Db) {
    this.cases = new CasesRepo(db);
    this.runs = new RunsRepo(db);
    this.reads = new ReadsRepo(db);
  }

  // ---- cases ----
  insertCase(c: CaseInsert): Promise<EvalCase> {
    return this.cases.insertCase(c);
  }
  findCaseBySourceFinding(ws: string, agentId: string, findingId: string): Promise<EvalCase | null> {
    return this.cases.findCaseBySourceFinding(ws, agentId, findingId);
  }
  getCase(ws: string, id: string): Promise<EvalCase | null> {
    return this.cases.getCase(ws, id);
  }
  listCases(ws: string, agentId: string): Promise<EvalCase[]> {
    return this.cases.listCases(ws, agentId);
  }
  updateCase(ws: string, id: string, patch: CaseUpdate): Promise<EvalCase | null> {
    return this.cases.updateCase(ws, id, patch);
  }
  deleteCase(ws: string, id: string): Promise<boolean> {
    return this.cases.deleteCase(ws, id);
  }
  loadFindingSource(ws: string, findingId: string): Promise<FindingSource | null> {
    return this.cases.loadFindingSource(ws, findingId);
  }
  loadAgentConfig(ws: string, agentId: string): Promise<Pick<RunSnapshotInput, 'agent' | 'skills'> | null> {
    return this.cases.loadAgentConfig(ws, agentId);
  }

  // ---- runs ----
  createRunWithSnapshot(
    ws: string,
    agentId: string,
    build: (snap: RunSnapshotInput) => RunSnapshotValues,
    caseLimit?: number,
  ): Promise<EvalRun> {
    return this.runs.createRunWithSnapshot(ws, agentId, build, caseLimit);
  }
  markRunning(runId: string): Promise<void> {
    return this.runs.markRunning(runId);
  }
  recordCaseResult(runId: string, r: EvalRunResult): Promise<boolean> {
    return this.runs.recordCaseResult(runId, r);
  }
  finishRun(runId: string, f: RunFinish): Promise<void> {
    return this.runs.finishRun(runId, f);
  }
  failRun(runId: string, error: string): Promise<void> {
    return this.runs.failRun(runId, error);
  }
  failInterrupted(): Promise<number> {
    return this.runs.failInterrupted();
  }
  getRunStatus(ws: string, id: string): Promise<EvalRun | null> {
    return this.runs.getRunStatus(ws, id);
  }
  listRuns(ws: string, agentId: string, cursor?: string | null, limit?: number): Promise<EvalRunPage> {
    return this.runs.listRuns(ws, agentId, cursor, limit);
  }

  // ---- reads ----
  getRunDetail(ws: string, id: string): Promise<EvalRunDetail | null> {
    return this.reads.getRunDetail(ws, id);
  }
  listResults(runId: string): Promise<EvalRunResult[]> {
    return this.reads.listResults(runId);
  }
  latestDone(ws: string, agentId: string): Promise<EvalRun | null> {
    return this.reads.latestDone(ws, agentId);
  }
  previousSameDatasetDone(ws: string, agentId: string, beforeRunId: string, datasetVersion: string): Promise<EvalRun | null> {
    return this.reads.previousSameDatasetDone(ws, agentId, beforeRunId, datasetVersion);
  }
  trend(ws: string, agentId: string, limit: number = TREND_POINTS): Promise<EvalTrendPoint[]> {
    return this.reads.trend(ws, agentId, limit);
  }
  summary(ws: string, agentId: string): Promise<EvalAgentSummary> {
    return this.reads.summary(ws, agentId);
  }
  dashboard(ws: string): Promise<EvalDashboard> {
    return this.reads.dashboard(ws);
  }
}
