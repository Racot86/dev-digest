import type {
  EvalCase,
  EvalCaseInputSnapshot,
  EvalExpectationKind,
  EvalRunMetrics,
  EvalAgentConfigSnapshot,
  EvalRunResult,
  Finding,
} from '@devdigest/shared';

/**
 * Internal (non-wire) types for the eval module. Pure type declarations: no I/O,
 * so scoring / versioning / compare can import them without touching the db.
 */

/** A frozen case as scored (an `EvalCase` minus mutable bookkeeping). */
export interface FrozenCase {
  id: string;
  name: string;
  expectation_kind: EvalExpectationKind;
  file: string;
  start_line: number;
  end_line: number;
  severity?: EvalCase['severity'];
  category?: EvalCase['category'];
  input: EvalCaseInputSnapshot;
}

export interface DroppedFinding {
  finding: Finding;
  reason: string;
}

/** Output of the review engine for one case, before scoring. */
export interface CaseReviewOutput {
  kept: Finding[];
  dropped: DroppedFinding[];
  costUsd: number | null;
  tokensIn: number;
  tokensOut: number;
  durationMs: number;
}

/** Per-case score computed by `scoreCase`. */
export interface CaseScore {
  matched: boolean;
  matchedFindingIds: string[];
  falsePositiveCount: number;
  duplicateCount: number;
  unlabelledCount: number;
  citationValidCount: number;
  citationInvalidCount: number;
  passed: boolean;
}

/** Input for `aggregateRun`. */
export interface ScoredCase {
  frozenCaseId: string;
  expectationKind: EvalExpectationKind;
  score: CaseScore | null;
  errored: boolean;
  error?: string | null;
  costUsd: number | null;
}

export interface AggregatedRun {
  status: 'done' | 'failed';
  metrics: EvalRunMetrics;
  costUsd: number | null;
  error?: string | null;
}

export type { EvalAgentConfigSnapshot };

/** Stored PR data for one finding (what `repository.loadFindingSource` returns). */
export interface FindingSource {
  finding: Pick<Finding, 'id' | 'file' | 'start_line' | 'end_line'> & {
    severity: Finding['severity'];
    category: Finding['category'];
    title: string;
  };
  decision: 'accepted' | 'dismissed' | 'pending';
  pr: {
    id: string;
    number: number;
    title: string;
    body: string | null;
    headSha: string;
    lastReviewedSha: string | null;
  };
  repoFullName: string;
  files: { path: string; additions: number; deletions: number; patch: string | null }[];
}

/** Terminal write for a run (see `EvalRepository.finishRun`). */
export interface RunFinish {
  status: 'done' | 'failed';
  metrics?: EvalRunMetrics;
  costUsd: number | null;
  tokensIn: number;
  tokensOut: number;
  durationMs: number;
  error?: string | null;
}

/** The slice of the repository the executor needs (port; implemented by `EvalRepository`). */
export interface EvalExecutorRepo {
  markRunning(runId: string): Promise<void>;
  recordCaseResult(runId: string, r: EvalRunResult): Promise<boolean>;
  finishRun(runId: string, f: RunFinish): Promise<void>;
  failRun(runId: string, error: string): Promise<void>;
}
