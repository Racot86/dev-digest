import { z } from 'zod';
import { Finding, FindingCategory, Severity } from './findings.js';
import { Provider } from './knowledge.js';

/**
 * Eval pipeline contracts (replaces the template Eval* shapes that used to live in
 * `knowledge.ts` / `eval-ci.ts`). Field names are snake_case on the wire.
 * Both vendored copies (server + client) MUST stay byte-identical (parity test).
 */

// ---- Limits (shared by server validation and the case modal) ----
export const EVAL_NAME_MAX = 120;
export const EVAL_FILE_MAX = 1024;
export const EVAL_LINE_MAX = 1_000_000;
export const EVAL_NOTES_MAX = 4000;
/** Diff size cap, measured in UTF-8 bytes (not UTF-16 code units). */
export const EVAL_DIFF_MAX_BYTES = 524_288;

// ---- Enums ----
export const EvalOwnerKind = z.enum(['skill', 'agent']);
export type EvalOwnerKind = z.infer<typeof EvalOwnerKind>;

export const EvalExpectationKind = z.enum(['must_find', 'must_not_flag']);
export type EvalExpectationKind = z.infer<typeof EvalExpectationKind>;

export const EvalCaseStatus = z.enum(['draft', 'active']);
export type EvalCaseStatus = z.infer<typeof EvalCaseStatus>;

export const EvalCaseSource = z.enum(['finding', 'manual']);
export type EvalCaseSource = z.infer<typeof EvalCaseSource>;

export const EvalRunStatus = z.enum(['queued', 'running', 'done', 'failed']);
export type EvalRunStatus = z.infer<typeof EvalRunStatus>;

export const EvalCaseOutcome = z.enum(['passed', 'failed', 'errored', 'never_run']);
export type EvalCaseOutcome = z.infer<typeof EvalCaseOutcome>;

// ---- Field primitives ----
const EvalName = z.string().min(1).max(EVAL_NAME_MAX);
const EvalFile = z
  .string()
  .min(1)
  .max(EVAL_FILE_MAX)
  .refine((s) => !s.includes('\0'), { message: 'file must not contain NUL' });
const EvalLine = z.number().int().min(1).max(EVAL_LINE_MAX);
const EvalNotes = z.string().max(EVAL_NOTES_MAX);

// ---- Case input snapshot ----
export const EvalCaseInputFile = z.object({
  path: z.string().max(1024),
  previous_path: z.string().nullish(),
  status: z.string(),
  additions: z.number().int(),
  deletions: z.number().int(),
});
export type EvalCaseInputFile = z.infer<typeof EvalCaseInputFile>;

export const EvalCaseInputMeta = z.object({
  title: z.string().max(500).nullish(),
  body: z.string().max(20000).nullish(),
  repo_full_name: z.string().nullish(),
  pr_number: z.number().int().nullish(),
  base_sha: z.string().nullish(),
  head_sha: z.string().nullish(),
});
export type EvalCaseInputMeta = z.infer<typeof EvalCaseInputMeta>;

export const EvalCaseInputSnapshot = z.object({
  diff: z
    .string()
    .refine((s) => new TextEncoder().encode(s).byteLength <= EVAL_DIFF_MAX_BYTES, {
      message: `diff must be at most ${EVAL_DIFF_MAX_BYTES} UTF-8 bytes`,
    }),
  files: z.array(EvalCaseInputFile).max(500),
  meta: EvalCaseInputMeta,
});
export type EvalCaseInputSnapshot = z.infer<typeof EvalCaseInputSnapshot>;

// ---- Cases ----
export const EvalCaseLastOutcome = z.object({
  outcome: EvalCaseOutcome,
  run_id: z.string().nullish(),
  expected: z.number().int(),
  got: z.number().int(),
});
export type EvalCaseLastOutcome = z.infer<typeof EvalCaseLastOutcome>;

export const EvalCase = z.object({
  id: z.string(),
  agent_id: z.string().nullable(),
  name: z.string(),
  expectation_kind: EvalExpectationKind.nullable(),
  file: z.string().nullable(),
  start_line: z.number().int().nullable(),
  end_line: z.number().int().nullable(),
  severity: Severity.nullish(),
  category: FindingCategory.nullish(),
  input: EvalCaseInputSnapshot,
  source_kind: EvalCaseSource,
  source_finding_id: z.string().nullable(),
  source_pr_id: z.string().nullable(),
  source_head_sha: z.string().nullable(),
  status: EvalCaseStatus,
  notes: z.string().nullish(),
  created_at: z.string(),
  updated_at: z.string(),
  last_outcome: EvalCaseLastOutcome.nullable(),
});
export type EvalCase = z.infer<typeof EvalCase>;

/** Preview of a finding-sourced case. Never persisted. */
export const EvalCaseDraft = z.object({
  agent_id: z.string(),
  name: z.string(),
  expectation_kind: EvalExpectationKind,
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  severity: Severity.nullish(),
  category: FindingCategory.nullish(),
  input: EvalCaseInputSnapshot,
  source_finding_id: z.string(),
  source_pr_id: z.string().nullable(),
  source_head_sha: z.string().nullable(),
  status: EvalCaseStatus,
  notes: z.string().nullish(),
  pr_head_sha: z.string().nullable(),
  reviewed_head_sha: z.string().nullable(),
  head_sha_mismatch: z.boolean(),
  narrowed_to_file: z.boolean(),
  notice: z.string().optional(),
});
export type EvalCaseDraft = z.infer<typeof EvalCaseDraft>;

/** Fields editable by the user (AC-12) plus the explicit activation status. */
const EvalCaseEditable = {
  name: EvalName,
  expectation_kind: EvalExpectationKind,
  file: EvalFile,
  start_line: EvalLine,
  end_line: EvalLine,
  severity: Severity.nullish(),
  category: FindingCategory.nullish(),
  notes: EvalNotes.nullish(),
  status: EvalCaseStatus.default('draft'),
};

/**
 * Create body. The `finding` branch has NO `input`: the server derives input and
 * provenance, and unknown keys (a forged `input`) are stripped by Zod.
 */
export const EvalCaseCreate = z.discriminatedUnion('source', [
  z.object({
    source: z.literal('finding'),
    source_finding_id: z.string().uuid(),
    ...EvalCaseEditable,
  }),
  z.object({
    source: z.literal('manual'),
    input: EvalCaseInputSnapshot,
    ...EvalCaseEditable,
  }),
]);
export type EvalCaseCreate = z.infer<typeof EvalCaseCreate>;
export type EvalCaseCreateBody = z.input<typeof EvalCaseCreate>;

/** Patch body: AC-12 fields + status. Strict, so `input` / `source_*` get 422. */
export const EvalCasePatch = z
  .object({
    name: EvalName,
    expectation_kind: EvalExpectationKind,
    file: EvalFile,
    start_line: EvalLine,
    end_line: EvalLine,
    severity: Severity.nullable(),
    category: FindingCategory.nullable(),
    notes: EvalNotes.nullable(),
    status: EvalCaseStatus,
  })
  .partial()
  .strict();
export type EvalCasePatch = z.infer<typeof EvalCasePatch>;

// ---- Agent config snapshot (NO credentials) ----
export const EvalAgentConfigSkill = z.object({
  id: z.string(),
  name: z.string(),
  version: z.number().int(),
  body: z.string(),
});
export type EvalAgentConfigSkill = z.infer<typeof EvalAgentConfigSkill>;

export const EvalAgentConfigSnapshot = z.object({
  provider: Provider,
  model: z.string(),
  strategy: z.string(),
  system_prompt: z.string(),
  output_schema: z.unknown().nullish(),
  agent_version: z.number().int(),
  skills: z.array(EvalAgentConfigSkill),
  context: z.literal('diff_only'),
});
export type EvalAgentConfigSnapshot = z.infer<typeof EvalAgentConfigSnapshot>;

// ---- Runs ----
export const EvalRunMetrics = z.object({
  recall: z.number().nullable(),
  precision: z.number().nullable(),
  grounding_pass_rate: z.number().nullable(),
  invalid_citation_count: z.number().int(),
  true_positives: z.number().int(),
  false_positives: z.number().int(),
  unlabelled_findings: z.number().int(),
  duplicate_findings: z.number().int(),
  cases_passed: z.number().int(),
  cases_total: z.number().int(),
  cases_errored: z.number().int(),
});
export type EvalRunMetrics = z.infer<typeof EvalRunMetrics>;

/** Lightweight projection: no snapshots, inputs or findings. */
export const EvalRun = z.object({
  id: z.string(),
  agent_id: z.string(),
  agent_name: z.string(),
  status: EvalRunStatus,
  provider: z.string(),
  model: z.string(),
  prompt_version: z.string(),
  agent_version: z.number().int(),
  dataset_version: z.string(),
  case_count: z.number().int(),
  trials: z.number().int(),
  metrics: EvalRunMetrics.nullable(),
  cost_usd: z.number().nullable(),
  tokens_in: z.number().int(),
  tokens_out: z.number().int(),
  started_at: z.string(),
  finished_at: z.string().nullish(),
  duration_ms: z.number().int().nullish(),
  progress: z.object({ done: z.number().int(), total: z.number().int() }),
  error: z.string().nullish(),
});
export type EvalRun = z.infer<typeof EvalRun>;

/** Case snapshot inside a run detail: the input omits the (large) diff. */
export const EvalCaseSnapshot = EvalCase.omit({ input: true, last_outcome: true }).extend({
  input: z.object({
    diff: z.string().optional(),
    files: z.array(EvalCaseInputFile),
    meta: EvalCaseInputMeta,
  }),
});
export type EvalCaseSnapshot = z.infer<typeof EvalCaseSnapshot>;

export const EvalDroppedFinding = z.object({
  finding: Finding,
  reason: z.string(),
});
export type EvalDroppedFinding = z.infer<typeof EvalDroppedFinding>;

export const EvalRunResult = z.object({
  id: z.string().optional(),
  frozen_case_id: z.string(),
  case_deleted: z.boolean(),
  case_snapshot: EvalCaseSnapshot,
  kept_findings: z.array(Finding),
  dropped_findings: z.array(EvalDroppedFinding),
  matched: z.boolean(),
  matched_finding_ids: z.array(z.string()),
  true_positive_count: z.number().int().optional(),
  false_positive_count: z.number().int(),
  duplicate_count: z.number().int(),
  unlabelled_count: z.number().int(),
  citation_valid_count: z.number().int(),
  citation_invalid_count: z.number().int(),
  passed: z.boolean(),
  errored: z.boolean(),
  error: z.string().nullish(),
  cost_usd: z.number().nullable(),
  tokens_in: z.number().int(),
  tokens_out: z.number().int(),
  duration_ms: z.number().int(),
});
export type EvalRunResult = z.infer<typeof EvalRunResult>;

export const EvalRunDetail = EvalRun.extend({
  agent_config_snapshot: EvalAgentConfigSnapshot,
  cases_snapshot: z.array(EvalCaseSnapshot),
  results: z.array(EvalRunResult),
});
export type EvalRunDetail = z.infer<typeof EvalRunDetail>;

// ---- Dry-run trial of one case (nothing persisted) ----
export const EvalCaseTrial = z.object({
  passed: z.boolean(),
  errored: z.boolean(),
  error: z.string().nullish(),
  matched: z.boolean(),
  expectation_kind: EvalExpectationKind,
  kept_findings: z.array(Finding),
  false_positive_count: z.number().int(),
  citation_valid_count: z.number().int(),
  citation_invalid_count: z.number().int(),
  cost_usd: z.number().nullable(),
  tokens_in: z.number().int(),
  tokens_out: z.number().int(),
  duration_ms: z.number().int(),
  model: z.string(),
  agent_version: z.number().int(),
});
export type EvalCaseTrial = z.infer<typeof EvalCaseTrial>;

export const EvalRunPage = z.object({
  items: z.array(EvalRun),
  next_cursor: z.string().nullish(),
});
export type EvalRunPage = z.infer<typeof EvalRunPage>;

// ---- Trend / summary / dashboard ----
export const EvalTrendPoint = z.object({
  run_id: z.string(),
  finished_at: z.string(),
  recall: z.number().nullable(),
  precision: z.number().nullable(),
  grounding_pass_rate: z.number().nullable(),
  model: z.string(),
  provider: z.string(),
  prompt_version: z.string(),
  agent_version: z.number().int(),
  dataset_version: z.string(),
  cost_usd: z.number().nullable(),
  trials: z.number().int(),
});
export type EvalTrendPoint = z.infer<typeof EvalTrendPoint>;

export const EvalAgentSummary = z.object({
  latest_done: EvalRun.nullable(),
  previous_same_dataset_done: EvalRun.nullable(),
  /** At most 50 points, chronological. */
  trend: z.array(EvalTrendPoint).max(50),
});
export type EvalAgentSummary = z.infer<typeof EvalAgentSummary>;

export const EvalDashboardAgent = z.object({
  agent_id: z.string(),
  name: z.string(),
  model: z.string(),
  cases_active: z.number().int(),
  /** Latest run of any status. */
  latest_run: EvalRun.nullable(),
  /** Latest run with status `done` (independent of the latest status). */
  latest_done: EvalRun.nullable(),
  sparkline: z
    .array(
      z.object({
        recall: z.number().nullable(),
        precision: z.number().nullable(),
        grounding_pass_rate: z.number().nullable(),
        dataset_version: z.string(),
        finished_at: z.string(),
      }),
    )
    .max(10),
});
export type EvalDashboardAgent = z.infer<typeof EvalDashboardAgent>;

export const EvalDashboard = z.object({
  agents: z.array(EvalDashboardAgent),
  recent_runs: z.array(EvalRun).max(20),
});
export type EvalDashboard = z.infer<typeof EvalDashboard>;

// ---- Compare ----
const NullableNumber = z.number().nullable();

export const EvalCompare = z.object({
  a: EvalRun,
  b: EvalRun,
  same_dataset: z.boolean(),
  dataset_diff: z.object({
    added: z.array(z.string()),
    removed: z.array(z.string()),
    changed: z.array(z.string()),
  }),
  deltas: z.object({
    recall: NullableNumber,
    precision: NullableNumber,
    grounding_pass_rate: NullableNumber,
    invalid_citation_count: NullableNumber,
    cost_usd: NullableNumber,
  }),
  system_prompt: z.object({ a: z.string(), b: z.string() }),
  skills_diff: z.object({
    added: z.array(z.string()),
    removed: z.array(z.string()),
    version_changed: z.array(z.string()),
  }),
  flipped_cases: z.array(
    z.object({
      case_id: z.string(),
      name: z.string(),
      a_passed: z.boolean(),
      b_passed: z.boolean(),
    }),
  ),
  warnings: z.array(z.string()),
});
export type EvalCompare = z.infer<typeof EvalCompare>;

export const EvalRunAllResult = z.object({
  started: z.array(EvalRun),
  skipped: z.array(z.object({ agent_id: z.string(), reason: z.string() })),
});
export type EvalRunAllResult = z.infer<typeof EvalRunAllResult>;
