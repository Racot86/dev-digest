import { z } from 'zod';

/**
 * PR Brief building blocks: Intent, Blast radius, Risks, PR History,
 * Smart Diff. Composed into PrBrief.
 */

// ---- Intent ----
/** Why a reference linked from the PR could not be read into the intent. */
export const MissingContextReason = z.enum([
  'not_found', // file / issue does not exist
  'fetch_failed', // request or read errored
  'unavailable', // no GitHub token, or external URL fetching is off
  'blocked', // path rejected by the security re-check
  'over_budget', // skipped: reference byte budget already spent
]);
export type MissingContextReason = z.infer<typeof MissingContextReason>;

export const MissingContext = z.object({
  source: z.string(),
  reason: MissingContextReason,
});
export type MissingContext = z.infer<typeof MissingContext>;

export const Intent = z.object({
  intent: z.string(),
  in_scope: z.array(z.string()),
  out_of_scope: z.array(z.string()),
  /** Linked references that could not be loaded — the intent was built without them. */
  missing_context: z.array(MissingContext).optional(),
});
export type Intent = z.infer<typeof Intent>;

// ---- Blast radius ----
export const ChangedSymbol = z.object({
  name: z.string(),
  file: z.string(),
  kind: z.string(),
});
export type ChangedSymbol = z.infer<typeof ChangedSymbol>;

export const BlastCaller = z.object({
  name: z.string(),
  file: z.string(),
  line: z.number().int(),
});
export type BlastCaller = z.infer<typeof BlastCaller>;

export const DownstreamImpact = z.object({
  symbol: z.string(),
  callers: z.array(BlastCaller),
  endpoints_affected: z.array(z.string()),
  crons_affected: z.array(z.string()),
  /** Declaring file of `symbol` (first one if the name is declared in several changed files). */
  file: z.string().optional(),
  /** Max file_rank of this symbol's callers; 0 on the degraded path. Drives ordering. */
  rank: z.number().optional(),
});
export type DownstreamImpact = z.infer<typeof DownstreamImpact>;

export const BlastDegradedReason = z.enum([
  'flag_off',
  'index_failed',
  'index_partial',
  'repo_too_large',
  'no_data',
  'no_changed_files',
]);
export type BlastDegradedReason = z.infer<typeof BlastDegradedReason>;

export const BlastStats = z.object({
  symbols: z.number().int().nonnegative(),
  callers: z.number().int().nonnegative(),
  endpoints: z.number().int().nonnegative(),
  crons: z.number().int().nonnegative(),
});
export type BlastStats = z.infer<typeof BlastStats>;

export const BlastLimits = z.object({
  max_callers_per_symbol: z.number().int().positive(),
  bfs_depth: z.number().int().positive(),
});
export type BlastLimits = z.infer<typeof BlastLimits>;

export const BlastRadius = z.object({
  changed_symbols: z.array(ChangedSymbol),
  downstream: z.array(DownstreamImpact),
  summary: z.string(),
  // --- additive (L04), all optional so existing PrBrief payloads still parse ---
  stats: BlastStats.optional(),
  limits: BlastLimits.optional(),
  degraded: z.boolean().optional(),
  reason: BlastDegradedReason.optional(),
  /** Endpoints found on the degraded path that cannot be tied to one symbol. */
  unattributed_endpoints: z.array(z.string()).optional(),
});
export type BlastRadius = z.infer<typeof BlastRadius>;

// ---- Risks ----
export const RiskSeverity = z.enum(['high', 'medium', 'low']);
export type RiskSeverity = z.infer<typeof RiskSeverity>;

export const Risk = z.object({
  kind: z.string().min(1),
  title: z.string().min(1),
  explanation: z.string().min(1),
  severity: RiskSeverity,
  file_refs: z.array(z.string().min(1)).min(1),
});
export type Risk = z.infer<typeof Risk>;

export const Risks = z.object({
  risks: z.array(Risk).max(8),
});
export type Risks = z.infer<typeof Risks>;

// ---- PR History ----
export const PrHistoryItem = z.object({
  pr_number: z.number().int(),
  title: z.string(),
  merged_at: z.string(),
  author: z.string(),
  files_overlap: z.array(z.string()),
  notes: z.string(),
});
export type PrHistoryItem = z.infer<typeof PrHistoryItem>;

export const PrHistory = z.object({
  history: z.array(PrHistoryItem),
});
export type PrHistory = z.infer<typeof PrHistory>;

// ---- Smart Diff ----
export const SmartDiffRole = z.enum(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
export type SmartDiffRole = z.infer<typeof SmartDiffRole>;

export const SmartDiffFile = z.object({
  path: z.string(),
  pseudocode_summary: z.string().nullish(),
  additions: z.number().int(),
  deletions: z.number().int(),
  finding_lines: z.array(z.number().int()),
});
export type SmartDiffFile = z.infer<typeof SmartDiffFile>;

export const SmartDiffGroup = z.object({
  role: SmartDiffRole,
  files: z.array(SmartDiffFile),
});
export type SmartDiffGroup = z.infer<typeof SmartDiffGroup>;

export const ProposedSplit = z.object({
  name: z.string(),
  files: z.array(z.string()),
});
export type ProposedSplit = z.infer<typeof ProposedSplit>;

export const SmartDiff = z.object({
  groups: z.array(SmartDiffGroup),
  split_suggestion: z.object({
    too_big: z.boolean(),
    total_lines: z.number().int(),
    proposed_splits: z.array(ProposedSplit),
  }),
});
export type SmartDiff = z.infer<typeof SmartDiff>;

// ---- Review focus ----
export const ReviewFocusItem = z.object({
  file: z.string().min(1),
  line: z.number().int().min(1),
  reason: z.string().min(1),
});
export type ReviewFocusItem = z.infer<typeof ReviewFocusItem>;

// ---- Brief missing context ----
/** Why a brief input source could not be read (translated client-side from the `brief` namespace). */
export const BriefMissingReason = z.enum([
  'not_stored',
  'no_data',
  'none_attached',
  'clone_absent',
  'not_found',
  'unreadable',
  'blocked',
  'no_linked_issue',
  'unresolvable',
  'truncated',
]);
export type BriefMissingReason = z.infer<typeof BriefMissingReason>;

export const BriefMissingContext = z.object({
  /** `intent | blast | specs | linked_issue | over_budget | <spec path>` */
  source: z.string().min(1),
  reason: BriefMissingReason,
});
export type BriefMissingContext = z.infer<typeof BriefMissingContext>;

// ---- Composed PR Brief (pr_brief.json) ----
export const PrBrief = z.object({
  summary: z.string().min(1).max(600),
  review_focus: z.array(ReviewFocusItem).max(8),
  risks: Risks,
  intent: Intent.nullable(),
  blast: BlastRadius.nullable(),
  history: PrHistory,
  head_sha: z.string(),
  generated_at: z.string().datetime(),
  model: z.object({ provider: z.string(), model: z.string() }),
  missing_context: z.array(BriefMissingContext),
  dropped: z.object({
    risks: z.number().int().nonnegative(),
    review_focus: z.number().int().nonnegative(),
  }),
});
export type PrBrief = z.infer<typeof PrBrief>;

export const PrBriefResponse = z.object({
  brief: PrBrief.nullable(),
  stale: z.boolean(),
});
export type PrBriefResponse = z.infer<typeof PrBriefResponse>;
