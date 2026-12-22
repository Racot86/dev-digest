import { unzipSync } from 'fflate';
import type { CiRefreshResult, RepoRef, WorkflowRunMeta } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { NotFoundError } from '../../platform/errors.js';
import { ARTIFACT_FILE, ARTIFACT_NAME, MAX_ARTIFACT_ZIP_BYTES, MAX_RESULT_JSON_BYTES, RUNS_PER_INSTALLATION, WORKFLOW_FILE } from './constants.js';
import { acquireRefresh } from './refresh-lock.js';
import { RunsRepository, type PersistRun, type SyncInstallation } from './runs.repository.js';
import { verifyResult } from './verify.js';

const NO_ARTIFACT_ERROR = 'CI run produced no result artifact';

type Outcome =
  | { kind: 'ingested' }
  | { kind: 'ignored' }
  | { kind: 'rejected' | 'skipped'; reason: string };

const INGESTED: Outcome = { kind: 'ingested' };
const IGNORED: Outcome = { kind: 'ignored' };

/** Pull-based ingest of CI result artifacts. There is no inbound endpoint: we only fetch from GitHub. */
export class IngestService {
  private readonly repo: RunsRepository;
  constructor(private readonly container: Container) {
    this.repo = new RunsRepository(container.db);
  }

  async listRuns(...args: Parameters<RunsRepository['listRuns']>) {
    return this.repo.listRuns(...args);
  }

  async refresh(workspaceId: string, agentId?: string): Promise<CiRefreshResult> {
    if (agentId && !(await this.repo.agentInWorkspace(workspaceId, agentId))) {
      throw new NotFoundError('Agent not found');
    }
    const release = acquireRefresh(workspaceId);
    try {
      const result: CiRefreshResult = { ingested: 0, rejected: [], skipped: [], errors: [], synced_at: '' };
      const installations = await this.repo.listInstallationsForSync(workspaceId, agentId);
      const gh = await this.container.github().catch((e: unknown) => {
        for (const i of installations) {
          result.errors.push({ installation_id: i.id, repo: i.repo, message: msg(e) });
        }
        return null;
      });
      if (gh) {
        for (const inst of installations) {
          try {
            const runs = await gh.listWorkflowRuns(toRef(inst.repo), WORKFLOW_FILE, RUNS_PER_INSTALLATION);
            const known = await this.repo.knownRunKeys(workspaceId, inst.repo, runs.map((r) => r.id));
            for (const run of runs) {
              if (known.has(`${run.id}:${run.run_attempt}`)) continue;
              const entry = { installation_id: inst.id, repo: inst.repo, run_id: run.id };
              let outcome: Outcome;
              try {
                outcome = await this.ingestRun(gh, workspaceId, inst, run);
              } catch (e) {
                outcome = { kind: 'rejected', reason: msg(e) };
              }
              if (outcome.kind === 'ingested') result.ingested++;
              else if (outcome.kind !== 'ignored') result[outcome.kind].push({ ...entry, reason: outcome.reason });
            }
          } catch (e) {
            result.errors.push({ installation_id: inst.id, repo: inst.repo, message: msg(e) });
          }
        }
      }
      result.synced_at = new Date().toISOString();
      return result;
    } finally {
      release();
    }
  }

  private async ingestRun(
    gh: Awaited<ReturnType<Container['github']>>,
    workspaceId: string,
    inst: SyncInstallation,
    run: WorkflowRunMeta,
  ): Promise<Outcome> {
    if (run.status !== 'completed') return IGNORED;
    if (run.conclusion === 'cancelled' || run.conclusion === 'skipped') return IGNORED;

    const art = await gh.downloadRunArtifact(toRef(inst.repo), run.id, ARTIFACT_NAME, MAX_ARTIFACT_ZIP_BYTES);
    const base = {
      workspaceId,
      installationId: inst.id,
      agentId: inst.agentId,
      repo: inst.repo,
      githubRunId: run.id,
      runAttempt: run.run_attempt,
      headSha: run.head_sha,
      prNumber: run.pr_numbers[0] ?? null,
      ranAt: parseDate(run.run_started_at ?? run.updated_at),
      githubUrl: run.html_url,
    };

    if (art.kind === 'too_large') return { kind: 'rejected', reason: 'artifact exceeds 1 MB' };
    if (art.kind === 'missing' || art.kind === 'expired') {
      if (run.conclusion !== 'failure' && run.conclusion !== 'timed_out') {
        return { kind: 'skipped', reason: 'artifact unavailable' };
      }
      return this.save({
        ...base,
        status: 'failed',
        findingsCount: null,
        critical: null,
        warning: null,
        suggestion: null,
        gateTriggered: null,
        costUsd: null,
        durationMs: null,
        model: inst.agentModel,
        blockers: null,
        error: NO_ARTIFACT_ERROR,
      });
    }

    const json = extractResult(art.bytes);
    if (!json) return { kind: 'rejected', reason: 'result file missing or unreadable in artifact' };
    const v = verifyResult(run, inst, json);
    if (!v.ok) return { kind: 'rejected', reason: v.reason };
    const a = v.artifact;
    const count = a.findings_count;
    return this.save({
      ...base,
      prNumber: a.pr_number ?? base.prNumber,
      status: a.gate_triggered ? 'blocked' : count === 0 ? 'no_findings' : 'succeeded',
      findingsCount: count,
      critical: a.critical ?? null,
      warning: a.warning ?? null,
      suggestion: a.suggestion ?? null,
      gateTriggered: a.gate_triggered ?? null,
      costUsd: a.cost_usd,
      durationMs: a.duration_ms ?? null,
      model: a.model ?? inst.agentModel,
      blockers: a.blockers ?? null,
      error: null,
    });
  }

  private async save(p: PersistRun): Promise<Outcome> {
    return (await this.repo.persist(p)) ? INGESTED : IGNORED;
  }
}

/** Unzip defensively: cap uncompressed size via the filter, take only the result file. */
function extractResult(zip: Uint8Array): Uint8Array | null {
  try {
    const files = unzipSync(zip, {
      filter: (f) => f.name === ARTIFACT_FILE && f.originalSize <= MAX_RESULT_JSON_BYTES,
    });
    return files[ARTIFACT_FILE] ?? null;
  } catch {
    return null;
  }
}

function toRef(full: string): RepoRef {
  const [owner, name, ...rest] = full.split('/');
  if (!owner || !name || rest.length > 0) throw new Error(`Invalid repository "${full}"`);
  return { owner, name };
}

function parseDate(s: string | null): Date {
  const d = s ? new Date(s) : new Date();
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function msg(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).slice(0, 500);
}
