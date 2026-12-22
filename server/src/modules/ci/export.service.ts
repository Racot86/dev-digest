import { zipSync, strToU8 } from 'fflate';
import type { Container } from '../../platform/container.js';
import { AppError, ConfigError, NotFoundError, ValidationError } from '../../platform/errors.js';
import type {
  CiExport,
  CiExportInput,
  CiFile,
  CiInstallation,
  CiPreview,
  GitHubClient,
  RepoAccess,
  RepoRef,
} from '@devdigest/shared';
import {
  CI_BRANCH,
  MAX_WORKFLOW_BYTES,
  PR_TITLE,
  WORKFLOW_PATH,
  WORKFLOW_TEMPLATE_VERSION,
} from './constants.js';
import { loadRunnerBundle, RUNNER_PACKAGE_JSON, sha256Hex, type RunnerBundle } from './bundle.js';
import { buildManifest } from './manifest.js';
import { buildMemoryJsonl } from './memory-export.js';
import { toSlug, uniqueSlugs } from './slug.js';
import { generateWorkflow } from './workflow.js';
import {
  InstallationsRepository,
  type InstallationRow,
  type LastRunRow,
} from './installations.repository.js';

export const RUNNER_PATH = '.devdigest/runner/index.js';
export const RUNNER_PACKAGE_PATH = '.devdigest/runner/package.json';
export const MEMORY_PATH = '.devdigest/memory.jsonl';

export interface ExportServiceOptions {
  /** Override the runner bundle location (probes/tests). */
  bundlePath?: string;
}

interface BuiltFileSet {
  /** Full contents, including the runner bundle. */
  files: CiFile[];
  notices: string[];
  bundle: RunnerBundle;
  agent: { id: string; name: string; version: number; ciFailOn: string };
}

const byteLength = (s: string) => Buffer.byteLength(s, 'utf8');

/** Application layer for Export-to-CI. GitHub is reached only through `container.github()`. */
export class ExportService {
  private readonly installations: InstallationsRepository;

  constructor(
    private readonly container: Container,
    private readonly opts: ExportServiceOptions = {},
  ) {
    this.installations = new InstallationsRepository(container.db);
  }

  // ------------------------------------------------------------------ file set

  private async buildFileSet(
    workspaceId: string,
    agentId: string,
    input: CiExportInput,
  ): Promise<BuiltFileSet> {
    if (input.target !== 'gha') {
      throw new AppError('target_not_supported', `Target "${input.target}" is not supported yet`, 400);
    }
    const agent = await this.container.agentsRepo.getById(workspaceId, agentId);
    if (!agent) throw new NotFoundError('Agent not found');

    if (
      input.workflow_override !== undefined &&
      byteLength(input.workflow_override) > MAX_WORKFLOW_BYTES
    ) {
      throw new ValidationError('workflow_override exceeds 64 KB');
    }

    const linked = (await this.container.agentsRepo.linkedSkills(agent.id)).filter(
      (l) => l.skill.enabled,
    );
    const skillSlugs = uniqueSlugs(
      linked.map((l) => l.skill.name),
      'skill',
    );
    const manifest = buildManifest(
      {
        name: agent.name,
        provider: agent.provider,
        model: agent.model,
        systemPrompt: agent.systemPrompt,
        strategy: agent.strategy,
        ciFailOn: agent.ciFailOn,
        version: agent.version,
      },
      skillSlugs,
    );

    const memoryRows = await this.installations.memoryForExport(workspaceId, input.repo);
    const bundle = await loadRunnerBundle(this.opts.bundlePath);

    const workflow =
      input.workflow_override ??
      generateWorkflow({
        agentName: agent.name,
        agentVersion: agent.version,
        triggers: input.triggers,
        postAs: input.post_as,
      });

    const files: CiFile[] = [
      {
        path: `.devdigest/agents/${toSlug(agent.name, 'agent')}.yaml`,
        contents: manifest.yaml,
        editable: false,
      },
      ...linked.map((l, i) => ({
        path: `.devdigest/skills/${skillSlugs[i]}.md`,
        contents: l.skill.body,
        editable: false,
      })),
      { path: MEMORY_PATH, contents: buildMemoryJsonl(memoryRows), editable: false },
      {
        path: RUNNER_PATH,
        contents: bundle.contents,
        editable: false,
        size_bytes: bundle.size_bytes,
        sha256: bundle.sha256,
      },
      {
        // The ncc bundle is ESM; this makes Node load it as a module whatever the repo's own type is.
        path: RUNNER_PACKAGE_PATH,
        contents: RUNNER_PACKAGE_JSON,
        editable: false,
        size_bytes: byteLength(RUNNER_PACKAGE_JSON),
        sha256: sha256Hex(RUNNER_PACKAGE_JSON),
      },
      { path: WORKFLOW_PATH, contents: workflow, editable: true },
    ];
    return {
      files,
      notices: [...manifest.notices],
      bundle,
      agent: { id: agent.id, name: agent.name, version: agent.version, ciFailOn: agent.ciFailOn },
    };
  }

  /** Files as shown to the client: the (1.6 MB) runner bundle carries size + sha256 only. */
  private static display(files: CiFile[]): CiFile[] {
    return files.map((f) => (f.path === RUNNER_PATH ? { ...f, contents: '' } : f));
  }

  // ------------------------------------------------------------------ github

  private async github(): Promise<GitHubClient> {
    try {
      return await this.container.github();
    } catch (err) {
      if (err instanceof ConfigError) {
        throw new AppError(
          'github_token_missing',
          'No GitHub token is configured — add one in Settings › API Keys',
          400,
        );
      }
      throw err;
    }
  }

  private static ref(repo: string): RepoRef {
    const [owner = '', name = ''] = repo.split('/');
    return { owner, name };
  }

  private async checkAccess(gh: GitHubClient, repo: string): Promise<RepoAccess> {
    let access: RepoAccess | null = null;
    try {
      access = await gh.getRepoAccess(ExportService.ref(repo));
    } catch {
      access = null;
    }
    if (!access || !access.can_push) {
      throw new AppError('repo_not_writable', `Your GitHub token can't write to ${repo}`, 400);
    }
    return access;
  }

  private async checkOtherAgent(workspaceId: string, agentId: string, repo: string): Promise<void> {
    const other = await this.installations.findOtherAgentOnRepo(workspaceId, agentId, repo);
    if (other) {
      throw new AppError(
        'repo_has_other_agent',
        `${repo} already runs ${other.agentName} in CI — one DevDigest agent per repository`,
        409,
      );
    }
  }

  // ------------------------------------------------------------------ operations

  async preview(workspaceId: string, agentId: string, input: CiExportInput): Promise<CiPreview> {
    const built = await this.buildFileSet(workspaceId, agentId, input);
    const gh = await this.github();
    const access = await this.checkAccess(gh, input.repo);
    await this.checkOtherAgent(workspaceId, agentId, input.repo);
    const existing = await this.installations.findForAgentRepo(agentId, input.repo);

    const notices = [...built.notices];
    // Writing .github/workflows needs the `workflow` scope (classic PAT) or "Workflows: write".
    if (!access.token_scopes || !access.token_scopes.includes('workflow')) {
      notices.push(
        'The GitHub token needs workflow write permission (classic PAT "workflow" scope, or fine-grained "Workflows: Read and write") to push .github/workflows.',
      );
    }
    return {
      files: ExportService.display(built.files),
      default_branch: access.default_branch,
      notices,
      existing_installation_id: existing?.id ?? null,
    };
  }

  async exportPr(workspaceId: string, agentId: string, input: CiExportInput): Promise<CiExport> {
    const built = await this.buildFileSet(workspaceId, agentId, input);
    const gh = await this.github();
    const access = await this.checkAccess(gh, input.repo);
    await this.checkOtherAgent(workspaceId, agentId, input.repo);
    const ref = ExportService.ref(input.repo);

    let prUrl: string;
    try {
      await gh.commitFiles(ref, {
        branch: CI_BRANCH,
        base: access.default_branch,
        message: `${PR_TITLE} (agent v${built.agent.version})`,
        files: built.files.map((f) => ({ path: f.path, contents: f.contents })),
      });
      const open =
        (await gh.findOpenPr(ref, CI_BRANCH)) ??
        (await gh.openPullRequest(ref, {
          title: PR_TITLE,
          head: CI_BRANCH,
          base: access.default_branch,
          body: ExportService.prBody(built.agent.name, input.repo),
        }));
      prUrl = open.url;
    } catch (err) {
      throw new AppError(
        'github_write_failed',
        err instanceof Error ? err.message : 'GitHub write failed',
        502,
      );
    }

    const row = await this.installations.upsert(agentId, input.repo, {
      agentVersion: built.agent.version,
      ciFailOn: built.agent.ciFailOn,
      workflowVersion: WORKFLOW_TEMPLATE_VERSION,
      runnerSha256: built.bundle.sha256,
      triggers: [...input.triggers],
      postAs: input.post_as,
      branch: CI_BRANCH,
      prUrl,
    });
    return {
      installation: this.toDto(row, built.agent, undefined),
      files: ExportService.display(built.files),
      pr_url: prUrl,
    };
  }

  /** Zip of the same file set as the PR path; no GitHub write. */
  async exportZip(
    workspaceId: string,
    agentId: string,
    input: CiExportInput,
  ): Promise<{ bytes: Uint8Array; filename: string }> {
    // Same one-agent-per-repo rule as the PR path. No GitHub access check here: the zip needs no
    // token, and ingest can only read runs the user's own token can see.
    await this.checkOtherAgent(workspaceId, agentId, input.repo);
    const built = await this.buildFileSet(workspaceId, agentId, input);
    const entries: Record<string, Uint8Array> = {};
    for (const f of built.files) entries[f.path] = strToU8(f.contents);
    const bytes = zipSync(entries);

    await this.installations.upsert(agentId, input.repo, {
      agentVersion: built.agent.version,
      ciFailOn: built.agent.ciFailOn,
      workflowVersion: WORKFLOW_TEMPLATE_VERSION,
      runnerSha256: built.bundle.sha256,
      triggers: [...input.triggers],
      postAs: input.post_as,
      branch: null,
      prUrl: null,
    });
    return { bytes, filename: `devdigest-ci-${toSlug(built.agent.name, 'agent')}.zip` };
  }

  async listInstallations(workspaceId: string, agentId: string): Promise<CiInstallation[]> {
    const agent = await this.container.agentsRepo.getById(workspaceId, agentId);
    if (!agent) throw new NotFoundError('Agent not found');
    const rows = await this.installations.listForAgent(agent.id);
    const current = { version: agent.version, ciFailOn: agent.ciFailOn };
    return Promise.all(
      rows.map(async (row) => this.toDto(row, current, await this.installations.lastRun(row.id))),
    );
  }

  // ------------------------------------------------------------------ mapping

  private toDto(
    row: InstallationRow,
    agent: { version: number; ciFailOn: string },
    lastRun: LastRunRow | undefined,
  ): CiInstallation {
    const outdated =
      row.agentVersion !== agent.version ||
      row.ciFailOn !== agent.ciFailOn ||
      (row.workflowVersion ?? 0) < WORKFLOW_TEMPLATE_VERSION;
    return {
      id: row.id,
      agent_id: row.agentId,
      repo: row.repo,
      target_type: row.targetType,
      installed_at: row.installedAt.toISOString(),
      agent_version: row.agentVersion,
      ci_fail_on: row.ciFailOn as CiInstallation['ci_fail_on'],
      workflow_version: row.workflowVersion,
      runner_sha256: row.runnerSha256,
      triggers: row.triggers,
      post_as: row.postAs,
      branch: row.branch,
      pr_url: row.prUrl,
      outdated,
      last_run: lastRun
        ? {
            status: lastRun.status,
            ran_at: lastRun.ranAt ? lastRun.ranAt.toISOString() : null,
            github_url: lastRun.githubUrl,
          }
        : null,
    };
  }

  private static prBody(agentName: string, repo: string): string {
    const name = agentName.replace(/[\r\n]+/g, ' ').slice(0, 100);
    return [
      `Installs the DevDigest agent **${name}** as a pull-request review in \`${repo}\`.`,
      '',
      'Before merging:',
      '1. Add the repository secret `OPENROUTER_API_KEY` (Settings > Secrets and variables > Actions).',
      '2. Optional: to block merges, add the "DevDigest review" check as a required status check in branch protection, and set the agent\'s "Fail CI on" in DevDigest.',
      '3. Make sure Actions workflow permissions allow the workflow (Settings > Actions > General).',
      '',
      'The workflow runs only on same-repo pull requests and takes the manifest, skills and runner from the base branch; the PR head is only the diff source.',
      'Note: on `pull_request` a same-repo PR runs its own copy of this workflow file, so protect `.github/workflows/` and `.devdigest/` with CODEOWNERS or required reviews.',
    ].join('\n');
  }
}
