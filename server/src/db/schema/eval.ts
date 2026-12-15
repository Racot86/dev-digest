import { sql } from 'drizzle-orm';
import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  jsonb,
  timestamp,
  doublePrecision,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { workspaces } from './core';
import { pullRequests } from './pulls';
import { agents } from './agents';
import { findings } from './reviews';

// ============================================================ Eval / Conformance / Compose

export const evalCases = pgTable(
  'eval_cases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    ownerKind: text('owner_kind', { enum: ['skill', 'agent'] }).notNull(),
    ownerId: uuid('owner_id').notNull(),
    name: text('name').notNull(),
    inputDiff: text('input_diff'),
    inputFiles: jsonb('input_files'),
    inputMeta: jsonb('input_meta'),
    expectedOutput: jsonb('expected_output'),
    notes: text('notes'),
    // --- eval pipeline (additive; legacy rows stay valid as drafts) ---
    agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'cascade' }),
    expectationKind: text('expectation_kind', { enum: ['must_find', 'must_not_flag'] }),
    file: text('file'),
    startLine: integer('start_line'),
    endLine: integer('end_line'),
    severity: text('severity'),
    category: text('category'),
    // Provenance is immutable. source_kind keeps marking finding-sourced cases after the finding is deleted.
    sourceKind: text('source_kind', { enum: ['finding', 'manual'] }).notNull().default('manual'),
    sourceFindingId: uuid('source_finding_id').references(() => findings.id, { onDelete: 'set null' }),
    sourcePrId: uuid('source_pr_id'), // no FK: provenance only
    sourceHeadSha: text('source_head_sha'),
    status: text('status', { enum: ['draft', 'active'] }).notNull().default('draft'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('eval_cases_workspace_agent_idx').on(t.workspaceId, t.agentId),
    uniqueIndex('eval_cases_agent_source_finding_uq')
      .on(t.agentId, t.sourceFindingId)
      .where(sql`${t.sourceFindingId} IS NOT NULL`),
  ],
);

/** @deprecated Legacy template table; superseded by `eval_suite_runs` + `eval_case_results`. Untouched. */
export const evalRuns = pgTable('eval_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  caseId: uuid('case_id')
    .notNull()
    .references(() => evalCases.id, { onDelete: 'cascade' }),
  ranAt: timestamp('ran_at', { withTimezone: true }).defaultNow().notNull(),
  actualOutput: jsonb('actual_output'),
  pass: boolean('pass'),
  recall: doublePrecision('recall'),
  precision: doublePrecision('precision'),
  citationAccuracy: doublePrecision('citation_accuracy'),
  durationMs: integer('duration_ms'),
  costUsd: doublePrecision('cost_usd'),
});

export const evalSuiteRuns = pgTable(
  'eval_suite_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    status: text('status', { enum: ['queued', 'running', 'done', 'failed'] }).notNull().default('queued'),
    provider: text('provider'),
    model: text('model'),
    promptVersion: text('prompt_version'),
    agentVersion: text('agent_version'),
    datasetVersion: text('dataset_version'),
    agentConfigSnapshot: jsonb('agent_config_snapshot'),
    casesSnapshot: jsonb('cases_snapshot'),
    caseCount: integer('case_count').notNull().default(0),
    progressDone: integer('progress_done').notNull().default(0),
    recall: doublePrecision('recall'),
    precision: doublePrecision('precision'),
    groundingPassRate: doublePrecision('grounding_pass_rate'),
    invalidCitationCount: integer('invalid_citation_count'),
    truePositives: integer('true_positives'),
    falsePositives: integer('false_positives'),
    unlabelledFindings: integer('unlabelled_findings'),
    duplicateFindings: integer('duplicate_findings'),
    casesPassed: integer('cases_passed'),
    casesTotal: integer('cases_total'),
    casesErrored: integer('cases_errored'),
    costUsd: doublePrecision('cost_usd'),
    tokensIn: integer('tokens_in'),
    tokensOut: integer('tokens_out'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    durationMs: integer('duration_ms'),
    trials: integer('trials').notNull().default(1),
    error: text('error'),
  },
  (t) => [
    index('eval_suite_runs_agent_started_idx').on(t.agentId, t.startedAt.desc()),
    index('eval_suite_runs_workspace_started_idx').on(t.workspaceId, t.startedAt.desc()),
    index('eval_suite_runs_agent_status_finished_idx').on(t.agentId, t.status, t.finishedAt.desc()),
    uniqueIndex('eval_suite_runs_one_active_per_agent_uq')
      .on(t.agentId)
      .where(sql`${t.status} IN ('queued','running')`),
  ],
);

export const evalCaseResults = pgTable(
  'eval_case_results',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: uuid('run_id')
      .notNull()
      .references(() => evalSuiteRuns.id, { onDelete: 'cascade' }),
    // Deliberately NO FK to eval_cases: results survive live-case deletion.
    frozenCaseId: uuid('frozen_case_id').notNull(),
    caseSnapshot: jsonb('case_snapshot'),
    keptFindings: jsonb('kept_findings'),
    droppedFindings: jsonb('dropped_findings'),
    matched: boolean('matched'),
    matchedFindingIds: jsonb('matched_finding_ids'),
    falsePositiveCount: integer('false_positive_count').notNull().default(0),
    duplicateCount: integer('duplicate_count').notNull().default(0),
    unlabelledCount: integer('unlabelled_count').notNull().default(0),
    citationValidCount: integer('citation_valid_count').notNull().default(0),
    citationInvalidCount: integer('citation_invalid_count').notNull().default(0),
    passed: boolean('passed'),
    errored: boolean('errored').notNull().default(false),
    error: text('error'),
    costUsd: doublePrecision('cost_usd'),
    tokensIn: integer('tokens_in'),
    tokensOut: integer('tokens_out'),
    durationMs: integer('duration_ms'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('eval_case_results_run_case_uq').on(t.runId, t.frozenCaseId)],
);

export const conformanceChecks = pgTable('conformance_checks', {
  id: uuid('id').primaryKey().defaultRandom(),
  prId: uuid('pr_id')
    .notNull()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  specId: text('spec_id').notNull(),
  completenessPct: doublePrecision('completeness_pct'),
  items: jsonb('items'),
});

export const composedReviews = pgTable('composed_reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  prId: uuid('pr_id')
    .notNull()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  verdict: text('verdict'),
  postedAt: timestamp('posted_at', { withTimezone: true }),
  githubReviewId: text('github_review_id'),
});
