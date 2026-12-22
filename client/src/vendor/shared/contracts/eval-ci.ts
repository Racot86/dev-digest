import { z } from 'zod';
import { Verdict, Finding } from './findings.js';
import { Conformance, Provider, CiFailOn } from './knowledge.js';

/**
 * A4 — CI / Compose / Conformance API contracts (L06).
 *
 * These EXTEND the barrel. The eval shapes live in `eval.ts`; `Conformance`
 * lives in `knowledge.ts`. Here: the API-facing request/response shapes
 * (records persisted in `composed_reviews`, `ci_installations`, `ci_runs`,
 * `conformance_checks`).
 */

// ===========================================================================
// Compose Review
// ===========================================================================

export const ComposeReviewInput = z.object({
  /** Finding ids to fold into the draft (optional — body may be hand-written). */
  finding_ids: z.array(z.string()).default([]),
  /** Editable markdown body. If omitted, the server composes one from findings. */
  body: z.string().nullish(),
  verdict: Verdict.default('comment'),
  /** When true, attach selected findings as inline comments (path+line+body). */
  inline_comments: z.boolean().default(false),
});
export type ComposeReviewInput = z.infer<typeof ComposeReviewInput>;
/** Caller-facing input type — `.default()` fields stay optional (web hooks). */
export type ComposeReviewInputBody = z.input<typeof ComposeReviewInput>;

/** A persisted composed review (mirrors the `composed_reviews` row). */
export const ComposedReview = z.object({
  id: z.string(),
  pr_id: z.string(),
  body: z.string(),
  verdict: Verdict.nullable(),
  posted_at: z.string().nullable(),
  github_review_id: z.string().nullable(),
});
export type ComposedReview = z.infer<typeof ComposedReview>;

/** A preview (no GitHub side-effect) of what would be posted. */
export const ComposeReviewPreview = z.object({
  body: z.string(),
  verdict: Verdict,
  inline_comments: z.array(
    z.object({ path: z.string(), line: z.number().int(), body: z.string() }),
  ),
});
export type ComposeReviewPreview = z.infer<typeof ComposeReviewPreview>;

// ===========================================================================
// Export-to-CI + CI Runs
// ===========================================================================

export const CiTarget = z.enum(['gha', 'circle', 'jenkins', 'cli']);
export type CiTarget = z.infer<typeof CiTarget>;

/** One generated file in the CI bundle (path + editable contents). */
export const CiFile = z.object({
  path: z.string(),
  contents: z.string(),
  editable: z.boolean().default(true),
  /** Byte size of the file (set for large/binary-ish files such as the runner bundle). */
  size_bytes: z.number().int().nonnegative().optional(),
  /** Lowercase hex SHA-256 of the file bytes. */
  sha256: z.string().optional(),
});
export type CiFile = z.infer<typeof CiFile>;

/**
 * AgentManifest — the agent contract shared by the studio and the CI runner.
 *
 * The studio (`CiService.agentYaml`) WRITES this shape to
 * `.devdigest/agents/<slug>.yaml`; the agent-runner READS it. Keeping one Zod
 * schema for both ends guarantees the formats never drift. `skills` are slugs
 * resolved to `.devdigest/skills/<slug>.md`.
 */
export const AgentManifest = z.object({
  name: z.string().min(1),
  provider: Provider.default('openrouter'),
  model: z.string().min(1),
  system_prompt: z.string(),
  // Tolerate both a missing key and an explicit `null` (YAML `skills:` with no
  // value parses to null, which `.default([])` does NOT catch) — normalize both
  // to an empty array so manifests without skills validate cleanly.
  skills: z
    .array(z.string())
    .nullish()
    .transform((v) => v ?? []),
  strategy: z.enum(['auto', 'single-pass', 'map-reduce']).default('auto'),
  // CI gate policy (see CiFailOn) — when the posted review should BLOCK
  // (REQUEST_CHANGES + fail the check) vs just comment. Default: block on critical.
  ci_fail_on: CiFailOn.default('critical'),
  /** Studio agent version at export time (informational; optional for old manifests). */
  version: z.number().int().nullish(),
});
export type AgentManifest = z.infer<typeof AgentManifest>;
/** Caller-facing input type — `.default()` fields stay optional. */
export type AgentManifestInput = z.input<typeof AgentManifest>;

/** Request body for `POST /agents/:id/export-ci[/preview|/zip]`. */
export const CiExportInput = z
  .object({
    repo: z.string().regex(/^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/), // "owner/name"
    target: CiTarget.default('gha'),
    /** "open_pr" opens a PR with the files; "files" just returns/persists them. */
    action: z.enum(['open_pr', 'files']).default('open_pr'),
    post_as: z.enum(['github_review', 'pr_comment', 'none']).default('github_review'),
    triggers: z
      .array(z.enum(['opened', 'synchronize', 'reopened']))
      .default(['opened', 'synchronize'])
      .refine((t) => t.includes('opened') && t.includes('synchronize'), {
        message: 'triggers must include "opened" and "synchronize"',
      }),
    /** Accepted for backward compatibility; ignored (the PR base is the repo default branch). */
    base: z.string().optional(),
    /** Hand-edited workflow contents; replaces the generated workflow file only. */
    workflow_override: z.string().max(65536).optional(),
  })
  .strict();
export type CiExportInput = z.infer<typeof CiExportInput>;
/** Caller-facing input type — `.default()` fields stay optional (web hooks). */
export type CiExportInputBody = z.input<typeof CiExportInput>;

/** Response of `POST /agents/:id/export-ci/preview` — nothing is written to GitHub. */
export const CiPreview = z.object({
  files: z.array(CiFile),
  default_branch: z.string(),
  notices: z.array(z.string()),
  /** Id of the existing installation of this agent on this repo, if any. */
  existing_installation_id: z.string().nullable(),
});
export type CiPreview = z.infer<typeof CiPreview>;

/** A persisted CI installation (mirrors `ci_installations`). */
export const CiInstallation = z.object({
  id: z.string(),
  agent_id: z.string(),
  repo: z.string(),
  target_type: CiTarget,
  installed_at: z.string(),
  /** Snapshot of what was exported (null on rows created before snapshots existed). */
  agent_version: z.number().int().nullish(),
  ci_fail_on: CiFailOn.nullish(),
  workflow_version: z.number().int().nullish(),
  runner_sha256: z.string().nullish(),
  triggers: z.array(z.string()).nullish(),
  post_as: z.string().nullish(),
  branch: z.string().nullish(),
  pr_url: z.string().nullish(),
  /** True when the agent changed (version / fail-on) or the workflow template is newer. */
  outdated: z.boolean().nullish(),
  /** Newest ingested CI run of this installation. */
  last_run: z
    .object({
      status: z.string().nullable(),
      ran_at: z.string().nullable(),
      github_url: z.string().nullable(),
    })
    .nullish(),
});
export type CiInstallation = z.infer<typeof CiInstallation>;

/** Response of `POST /agents/:id/export-ci`. */
export const CiExport = z.object({
  installation: CiInstallation,
  files: z.array(CiFile),
  pr_url: z.string().nullable(),
});
export type CiExport = z.infer<typeof CiExport>;

export const CiRunStatus = z.enum(['succeeded', 'failed', 'no_findings', 'running', 'blocked']);
export type CiRunStatus = z.infer<typeof CiRunStatus>;

/** A CI run row (mirrors `ci_runs`) — ingested from GitHub Actions artifacts. */
export const CiRun = z.object({
  id: z.string(),
  ci_installation_id: z.string().nullable(),
  pr_number: z.number().int().nullable(),
  ran_at: z.string().nullable(),
  status: z.string().nullable(),
  findings_count: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  github_url: z.string().nullable(),
  source: z.string().nullable(),
  agent: z.string().nullish(),
  duration_s: z.number().nullish(),
  repo: z.string().nullish(),
  head_sha: z.string().nullish(),
  agent_id: z.string().nullish(),
  agent_run_id: z.string().nullish(),
  github_run_id: z.number().int().nullish(),
  run_attempt: z.number().int().nullish(),
  critical: z.number().int().nullish(),
  warning: z.number().int().nullish(),
  suggestion: z.number().int().nullish(),
  gate_triggered: z.boolean().nullish(),
});
export type CiRun = z.infer<typeof CiRun>;

/** Query of `GET /ci-runs`. */
export const CiRunsQuery = z.object({
  agent_id: z.string().uuid().optional(),
  repo: z.string().optional(),
  status: CiRunStatus.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type CiRunsQuery = z.infer<typeof CiRunsQuery>;

/** Body of `POST /ci-runs/refresh`. */
export const CiRefreshInput = z.object({ agent_id: z.string().uuid().optional() }).strict();
export type CiRefreshInput = z.infer<typeof CiRefreshInput>;

export const CiRefreshRunNote = z.object({
  installation_id: z.string(),
  repo: z.string(),
  run_id: z.number().int(),
  reason: z.string(),
});
export type CiRefreshRunNote = z.infer<typeof CiRefreshRunNote>;

/** Response of `POST /ci-runs/refresh` (pull-based ingest of run artifacts). */
export const CiRefreshResult = z.object({
  /** Runs newly stored. */
  ingested: z.number().int(),
  /** Runs whose artifact failed verification (nothing stored). */
  rejected: z.array(CiRefreshRunNote),
  /** Runs skipped (e.g. artifact unavailable). Non-finished runs are not listed. */
  skipped: z.array(CiRefreshRunNote),
  errors: z.array(
    z.object({ installation_id: z.string(), repo: z.string(), message: z.string() }),
  ),
  synced_at: z.string(),
});
export type CiRefreshResult = z.infer<typeof CiRefreshResult>;

/**
 * The artifact shape uploaded by the CI action (`devdigest-result.json`).
 * Ingested back on refresh to populate `ci_runs` (L06).
 */
export const CiResultArtifact = z.object({
  findings_count: z.number().int(),
  critical: z.number().int().nullish(),
  warning: z.number().int().nullish(),
  suggestion: z.number().int().nullish(),
  cost_usd: z.number().nullable(),
  duration_ms: z.number().int().nullish(),
  agent: z.string(),
  version: z.string().nullish(),
  pr_number: z.number().int().nullish(),
  // Identity + gate fields written by the runner so ingest can verify origin.
  repo: z
    .string()
    .regex(/^[^/\s]+\/[^/\s]+$/)
    .nullish(),
  head_sha: z
    .string()
    .regex(/^[0-9a-f]{40}$/)
    .nullish(),
  model: z.string().nullish(),
  agent_version: z.number().int().nullish(),
  ci_fail_on: CiFailOn.nullish(),
  gate_triggered: z.boolean().nullish(),
  blockers: z.number().int().nullish(),
});
export type CiResultArtifact = z.infer<typeof CiResultArtifact>;

// ===========================================================================
// Conformance (PRD ↔ PR) — API record (the analysis shape is `Conformance`)
// ===========================================================================

/** Request body for `POST /pulls/:id/conformance`. */
export const ConformanceInput = z.object({
  /** Spec path/id to compare against; if omitted, the first available spec. */
  spec: z.string().nullish(),
  provider: z.enum(['openai', 'anthropic', 'openrouter']).nullish(),
  model: z.string().nullish(),
});
export type ConformanceInput = z.infer<typeof ConformanceInput>;

/** A persisted conformance check (mirrors `conformance_checks` + the report). */
export const ConformanceReport = z.object({
  id: z.string(),
  pr_id: z.string(),
  report: Conformance,
});
export type ConformanceReport = z.infer<typeof ConformanceReport>;

// ===========================================================================
// Hooks (Secret-Leak + Phantom-API detectors) — emit grounding-exempt findings
// ===========================================================================

export const HookKind = z.enum(['secret_leak', 'phantom']);
export type HookKind = z.infer<typeof HookKind>;

/** Result of running the built-in detectors over a PR. */
export const HookScanResult = z.object({
  pr_id: z.string(),
  review_id: z.string().nullable(),
  findings: z.array(Finding),
});
export type HookScanResult = z.infer<typeof HookScanResult>;
