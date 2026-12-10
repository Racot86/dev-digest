import { and, eq, isNotNull, sql } from 'drizzle-orm';
import type {
  EvalAgentConfigSnapshot,
  EvalCase,
  EvalCaseCreate,
  EvalCaseInputSnapshot,
  EvalCaseSnapshot,
  EvalRun,
  EvalRunMetrics,
} from '@devdigest/shared';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import { AppError } from '../../../platform/errors.js';
export type { RunFinish } from '../types.js';

/** Shared errors, input types and row mappers for the eval repository slices. */

export class DuplicateCaseError extends AppError {
  constructor(public readonly existingId: string) {
    super('duplicate_case', 'An eval case already exists for this finding', 409, { existing_id: existingId });
  }
}

export class ActiveRunExistsError extends AppError {
  constructor(public readonly runId: string) {
    super('active_run_exists', 'An eval run is already queued or running for this agent', 409, {
      run_id: runId,
    });
  }
}

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type CaseRow = typeof t.evalCases.$inferSelect;

export interface CaseInsert {
  workspaceId: string;
  agentId: string;
  body: EvalCaseCreate;
  /** Final input (server-derived for `finding`, client-supplied for `manual`). */
  input: EvalCaseInputSnapshot;
  provenance?: { sourceFindingId: string; sourcePrId: string; sourceHeadSha: string };
}

export type CaseUpdate = Partial<{
  name: string;
  expectation_kind: 'must_find' | 'must_not_flag';
  file: string;
  start_line: number;
  end_line: number;
  severity: string | null;
  category: string | null;
  notes: string | null;
  status: 'draft' | 'active';
}>;

/** What the service's `build` callback gets from inside the snapshot transaction. */
export interface RunSnapshotInput {
  agent: typeof t.agents.$inferSelect;
  /** Enabled linked skills, ordered by link order then id. */
  skills: { id: string; name: string; version: number; body: string }[];
  /** Active, complete cases ordered by id (at most MAX_CASES_PER_RUN + 1 are read). */
  cases: EvalCase[];
}

export interface RunSnapshotValues {
  provider: string;
  model: string;
  promptVersion: string;
  agentVersion: number;
  datasetVersion: string;
  agentConfigSnapshot: EvalAgentConfigSnapshot;
  casesSnapshot: EvalCaseSnapshot[] | unknown[];
  caseCount: number;
  trials?: number;
}

// ---- helpers -----------------------------------------------------------------------------

export function pgErr(e: unknown): { code?: string; constraint?: string } {
  for (let cur: any = e, i = 0; cur && i < 4; cur = cur.cause, i++) {
    if (cur.code) return { code: cur.code, constraint: cur.constraint_name ?? cur.constraint };
  }
  return {};
}
export const isUnique = (e: unknown, name: string): boolean => {
  const p = pgErr(e);
  return p.code === '23505' && (p.constraint === undefined || p.constraint.includes(name));
};

const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);

/** Columns of a run row WITHOUT the heavy snapshots (AC-43 light projection). */
export const runLight = {
  id: t.evalSuiteRuns.id,
  agentId: t.evalSuiteRuns.agentId,
  agentName: t.agents.name,
  status: t.evalSuiteRuns.status,
  provider: t.evalSuiteRuns.provider,
  model: t.evalSuiteRuns.model,
  promptVersion: t.evalSuiteRuns.promptVersion,
  agentVersion: sql<number>`coalesce((${t.evalSuiteRuns.agentConfigSnapshot}->>'agent_version')::int, 0)`,
  datasetVersion: t.evalSuiteRuns.datasetVersion,
  caseCount: t.evalSuiteRuns.caseCount,
  trials: t.evalSuiteRuns.trials,
  progressDone: t.evalSuiteRuns.progressDone,
  recall: t.evalSuiteRuns.recall,
  precision: t.evalSuiteRuns.precision,
  groundingPassRate: t.evalSuiteRuns.groundingPassRate,
  invalidCitationCount: t.evalSuiteRuns.invalidCitationCount,
  truePositives: t.evalSuiteRuns.truePositives,
  falsePositives: t.evalSuiteRuns.falsePositives,
  unlabelledFindings: t.evalSuiteRuns.unlabelledFindings,
  duplicateFindings: t.evalSuiteRuns.duplicateFindings,
  casesPassed: t.evalSuiteRuns.casesPassed,
  casesTotal: t.evalSuiteRuns.casesTotal,
  casesErrored: t.evalSuiteRuns.casesErrored,
  costUsd: t.evalSuiteRuns.costUsd,
  tokensIn: t.evalSuiteRuns.tokensIn,
  tokensOut: t.evalSuiteRuns.tokensOut,
  startedAt: t.evalSuiteRuns.startedAt,
  finishedAt: t.evalSuiteRuns.finishedAt,
  durationMs: t.evalSuiteRuns.durationMs,
  error: t.evalSuiteRuns.error,
};
type RunLightRow = {
  [K in keyof typeof runLight]: (typeof runLight)[K] extends { _: { data: infer D } } ? D : never;
};

export function runRowToDto(r: any): EvalRun {
  const metrics: EvalRunMetrics | null =
    r.casesTotal === null
      ? null
      : {
          recall: r.recall,
          precision: r.precision,
          grounding_pass_rate: r.groundingPassRate,
          invalid_citation_count: r.invalidCitationCount ?? 0,
          true_positives: r.truePositives ?? 0,
          false_positives: r.falsePositives ?? 0,
          unlabelled_findings: r.unlabelledFindings ?? 0,
          duplicate_findings: r.duplicateFindings ?? 0,
          cases_passed: r.casesPassed ?? 0,
          cases_total: r.casesTotal ?? 0,
          cases_errored: r.casesErrored ?? 0,
        };
  return {
    id: r.id,
    agent_id: r.agentId,
    agent_name: r.agentName,
    status: r.status,
    provider: r.provider ?? '',
    model: r.model ?? '',
    prompt_version: r.promptVersion ?? '',
    agent_version: Number(r.agentVersion ?? 0),
    dataset_version: r.datasetVersion ?? '',
    case_count: r.caseCount,
    trials: r.trials,
    metrics,
    cost_usd: r.costUsd,
    tokens_in: r.tokensIn ?? 0,
    tokens_out: r.tokensOut ?? 0,
    started_at: r.startedAt.toISOString(),
    finished_at: iso(r.finishedAt),
    duration_ms: r.durationMs,
    progress: { done: r.progressDone, total: r.caseCount },
    error: r.error,
  };
}
export type { RunLightRow };

export function caseRowToDto(r: CaseRow, lastOutcome: EvalCase['last_outcome'] = null): EvalCase {
  return {
    id: r.id,
    agent_id: r.agentId,
    name: r.name,
    expectation_kind: r.expectationKind,
    file: r.file,
    start_line: r.startLine,
    end_line: r.endLine,
    severity: (r.severity as EvalCase['severity']) ?? null,
    category: (r.category as EvalCase['category']) ?? null,
    input: {
      diff: r.inputDiff ?? '',
      files: (r.inputFiles as EvalCaseInputSnapshot['files']) ?? [],
      meta: (r.inputMeta as EvalCaseInputSnapshot['meta']) ?? {},
    },
    source_kind: r.sourceKind,
    source_finding_id: r.sourceFindingId,
    source_pr_id: r.sourcePrId,
    source_head_sha: r.sourceHeadSha,
    status: r.status,
    notes: r.notes,
    created_at: r.createdAt.toISOString(),
    updated_at: r.updatedAt.toISOString(),
    last_outcome: lastOutcome,
  };
}

/** Strip the (large) diff out of a stored case snapshot. */
export function stripDiff(snap: any): EvalCaseSnapshot {
  if (!snap || typeof snap !== 'object') return snap;
  const { diff: _diff, ...input } = snap.input ?? {};
  return { ...snap, input };
}

export const isComplete = and(
  eq(t.evalCases.status, 'active'),
  isNotNull(t.evalCases.agentId),
  isNotNull(t.evalCases.expectationKind),
  isNotNull(t.evalCases.file),
  isNotNull(t.evalCases.startLine),
  isNotNull(t.evalCases.endLine),
);

// ---- repository --------------------------------------------------------------------------

/** Light run select (no snapshots) joined with the agent name. */
export function lightSelect(db: Db) {
  return db
    .select(runLight)
    .from(t.evalSuiteRuns)
    .innerJoin(t.agents, eq(t.agents.id, t.evalSuiteRuns.agentId));
}

/** Light projection (no snapshots, no results); used for polling. */
export async function fetchRunStatus(db: Db, ws: string, id: string): Promise<EvalRun | null> {
  const [row] = await lightSelect(db).where(and(eq(t.evalSuiteRuns.id, id), eq(t.evalSuiteRuns.workspaceId, ws)));
  return row ? runRowToDto(row) : null;
}
