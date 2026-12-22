import {
  pgTable,
  uuid,
  text,
  integer,
  bigint,
  boolean,
  jsonb,
  timestamp,
  doublePrecision,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { workspaces } from './core';
import { agents } from './agents';
import { agentRuns } from './runs';

export const ciInstallations = pgTable(
  'ci_installations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    repo: text('repo').notNull(),
    targetType: text('target_type', { enum: ['gha', 'circle', 'jenkins', 'cli'] }).notNull(),
    installedAt: timestamp('installed_at', { withTimezone: true }).defaultNow().notNull(),
    /** Snapshot of what was exported — drives the "outdated" flag. */
    agentVersion: integer('agent_version'),
    ciFailOn: text('ci_fail_on'),
    workflowVersion: integer('workflow_version'),
    runnerSha256: text('runner_sha256'),
    triggers: jsonb('triggers').$type<string[]>(),
    postAs: text('post_as'),
    branch: text('branch'),
    prUrl: text('pr_url'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('ci_installations_agent_repo_uq').on(t.agentId, t.repo)],
);

export const ciRuns = pgTable(
  'ci_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ciInstallationId: uuid('ci_installation_id').references(() => ciInstallations.id, {
      onDelete: 'set null',
    }),
    workspaceId: uuid('workspace_id').references(() => workspaces.id, { onDelete: 'cascade' }),
    agentRunId: uuid('agent_run_id').references(() => agentRuns.id, { onDelete: 'set null' }),
    prNumber: integer('pr_number'),
    ranAt: timestamp('ran_at', { withTimezone: true }),
    status: text('status'),
    findingsCount: integer('findings_count'),
    costUsd: doublePrecision('cost_usd'),
    githubUrl: text('github_url'),
    source: text('source'),
    repo: text('repo'),
    headSha: text('head_sha'),
    githubRunId: bigint('github_run_id', { mode: 'number' }),
    runAttempt: integer('run_attempt'),
    critical: integer('critical'),
    warning: integer('warning'),
    suggestion: integer('suggestion'),
    gateTriggered: boolean('gate_triggered'),
  },
  (t) => [
    // Per workspace: one tenant ingesting a run must not hide it from another.
    uniqueIndex('ci_runs_ws_repo_run_attempt_uq').on(t.workspaceId, t.repo, t.githubRunId, t.runAttempt),
    index('ci_runs_ws_ran_idx').on(t.workspaceId, t.ranAt),
  ],
);
