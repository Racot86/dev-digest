import type {
  EvalAgentSummary,
  EvalCase,
  EvalCaseCreate,
  EvalCaseDraft,
  EvalCasePatch,
  EvalCompare,
  EvalDashboard,
  EvalRun,
  EvalRunDetail,
  EvalRunPage,
  EvalCaseSnapshot,
  EvalCaseTrial,
  EvalAgentConfigSnapshot,
  EvalRunResult,
} from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { AppError, NotFoundError, ValidationError } from '../../platform/errors.js';
import { MAX_CASES_PER_RUN } from './constants.js';
import { CaseInputRefusal, deriveInputFromFinding, parseCaseDiff, validateExpectation } from './case-input.js';
import { compareRuns, type CompareSide } from './compare.js';
import { datasetVersion, promptVersion, caseContentHash } from './versioning.js';
import { ActiveRunExistsError, DuplicateCaseError, EvalRepository, type CaseUpdate } from './repository.js';
import { EvalExecutor, type EvalExecutorDeps, type RunSnapshots } from './executor.js';
import type { FrozenCase } from './types.js';

/**
 * Eval application service: case lifecycle, run start/read, compare, summary, dashboard.
 * Every method takes the caller's workspace id (resolved by the route from the auth port).
 */

/** A 422 with a machine-readable code (client reads `code` and `details.reason`). */
const refuse = (code: string, message: string, details: Record<string, unknown> = {}) =>
  new AppError(code, message, 422, { reason: code, ...details });

/** 409 duplicate carrying both id spellings (`existing_case_id` is what the client reads). */
const duplicate = (existingId: string) =>
  new AppError('duplicate_case', 'An eval case already exists for this finding', 409, {
    existing_case_id: existingId,
    existing_id: existingId,
  });

const NAME_MAX = 120;

/** Test seams: inject a repository / review function / logger instead of the real ones. */
export interface EvalServiceOverrides extends Pick<EvalExecutorDeps, 'reviewFn' | 'log'> {
  repo?: EvalRepository;
  executor?: EvalExecutor;
}

export class EvalService {
  private readonly repo: EvalRepository;
  private readonly executor: EvalExecutor;

  constructor(
    private readonly container: Container,
    overrides: EvalServiceOverrides = {},
  ) {
    this.repo = overrides.repo ?? new EvalRepository(container.db);
    this.executor =
      overrides.executor ??
      new EvalExecutor({
        container,
        repo: this.repo,
        ...(overrides.reviewFn ? { reviewFn: overrides.reviewFn } : {}),
        ...(overrides.log ? { log: overrides.log } : {}),
      });
  }

  // ---------------------------------------------------------------- cases

  listCases(ws: string, agentId: string): Promise<EvalCase[]> {
    return this.requireAgent(ws, agentId).then(() => this.repo.listCases(ws, agentId));
  }

  async getCase(ws: string, id: string): Promise<EvalCase> {
    const c = await this.repo.getCase(ws, id);
    if (!c) throw new NotFoundError('Eval case not found');
    return c;
  }

  async deleteCase(ws: string, id: string): Promise<void> {
    if (!(await this.repo.deleteCase(ws, id))) throw new NotFoundError('Eval case not found');
  }

  /** Read-only: builds the proposed case from stored PR data, writes nothing (AC-8). */
  async preview(ws: string, findingId: string): Promise<EvalCaseDraft> {
    const source = await this.repo.loadFindingSource(ws, findingId);
    if (!source) throw new NotFoundError('Finding not found');
    const agentId = await this.findingAgentId(findingId);
    if (!agentId || !(await this.container.agentsRepo.getById(ws, agentId))) {
      throw refuse('agent_missing', 'The agent that produced this finding no longer exists');
    }
    if (source.decision === 'pending') {
      throw refuse('finding_undecided', 'Accept or dismiss the finding first');
    }
    const existing = await this.repo.findCaseBySourceFinding(ws, agentId, findingId);
    if (existing) throw duplicate(existing.id);

    const d = this.derive(source);
    const accepted = source.decision === 'accepted';
    const f = source.finding;
    return {
      agent_id: agentId,
      name: f.title.slice(0, NAME_MAX),
      expectation_kind: accepted ? 'must_find' : 'must_not_flag',
      file: f.file,
      start_line: f.start_line,
      end_line: f.end_line,
      severity: f.severity,
      category: f.category,
      input: d.input,
      source_finding_id: f.id,
      source_pr_id: d.source_pr_id,
      source_head_sha: d.source_head_sha,
      // Only an accepted finding is proposed as active; a dismissed one stays a draft (AC-9/10).
      status: accepted ? 'active' : 'draft',
      notes: null,
      pr_head_sha: d.pr_head_sha,
      reviewed_head_sha: d.reviewed_head_sha,
      head_sha_mismatch: d.head_sha_mismatch,
      narrowed_to_file: d.narrowed_to_file,
      ...(d.notice ? { notice: d.notice } : {}),
    };
  }

  async createCase(ws: string, agentId: string, body: EvalCaseCreate): Promise<EvalCase> {
    await this.requireAgent(ws, agentId);

    if (body.source === 'manual') {
      const parsed = parseCaseDiff(body.input.diff);
      if (parsed.files.length === 0) {
        throw new CaseInputRefusal('diff_unparseable', 'The diff could not be parsed');
      }
      validateExpectation(body.input, body);
      return this.insert({ workspaceId: ws, agentId, body, input: body.input });
    }

    const source = await this.repo.loadFindingSource(ws, body.source_finding_id);
    if (!source) throw new NotFoundError('Finding not found');
    if ((await this.findingAgentId(body.source_finding_id)) !== agentId) {
      throw new NotFoundError('Finding not found');
    }
    // Re-check the decision at save time (AC-13a): the user may have changed it since the preview.
    const needed = body.expectation_kind === 'must_find' ? 'accepted' : 'dismissed';
    if (source.decision !== needed) {
      throw refuse('decision_changed', `The finding is no longer ${needed}`);
    }
    const existing = await this.repo.findCaseBySourceFinding(ws, agentId, body.source_finding_id);
    if (existing) throw duplicate(existing.id);

    // Input and provenance are server-derived; nothing from the client body is trusted for them.
    const d = this.derive(source);
    validateExpectation(d.input, body);
    return this.insert({
      workspaceId: ws,
      agentId,
      body,
      input: d.input,
      provenance: { sourceFindingId: source.finding.id, sourcePrId: d.source_pr_id, sourceHeadSha: d.source_head_sha },
    });
  }

  async updateCase(ws: string, id: string, patch: EvalCasePatch): Promise<EvalCase> {
    const current = await this.getCase(ws, id);
    const next = {
      file: patch.file ?? current.file,
      start_line: patch.start_line ?? current.start_line,
      end_line: patch.end_line ?? current.end_line,
      kind: patch.expectation_kind ?? current.expectation_kind,
      status: patch.status ?? current.status,
    };
    const touchesExpectation =
      patch.file !== undefined ||
      patch.start_line !== undefined ||
      patch.end_line !== undefined ||
      patch.expectation_kind !== undefined;
    if (touchesExpectation || (next.status === 'active' && current.status !== 'active')) {
      // Activation needs a complete, valid expectation; the input itself is immutable.
      if (next.file === null) throw new ValidationError('file is required', { field: 'file' });
      if (next.start_line === null) throw new ValidationError('start_line is required', { field: 'start_line' });
      if (next.end_line === null) throw new ValidationError('end_line is required', { field: 'end_line' });
      if (next.kind === null) throw new ValidationError('expectation_kind is required', { field: 'expectation_kind' });
      validateExpectation(current.input, { file: next.file, start_line: next.start_line, end_line: next.end_line });
    }
    const updated = await this.repo.updateCase(ws, id, patch as CaseUpdate);
    if (!updated) throw new NotFoundError('Eval case not found');
    return updated;
  }

  // ---------------------------------------------------------------- runs

  /** Snapshots cases + config atomically, returns the queued run and starts it in the background. */
  async startRun(ws: string, agentId: string, log?: { error(o: object, m: string): void }): Promise<EvalRun> {
    let frozen: RunSnapshots | undefined;
    let run: EvalRun;
    try {
      run = await this.repo.createRunWithSnapshot(ws, agentId, ({ agent, skills, cases }) => {
        if (cases.length === 0) {
          throw refuse('no_active_cases', 'Add or confirm at least one case');
        }
        if (cases.length > MAX_CASES_PER_RUN) {
          throw refuse('too_many_cases', `A run covers at most ${MAX_CASES_PER_RUN} active cases`);
        }
        const frozenCases: FrozenCase[] = cases.map((c) => ({
          id: c.id,
          name: c.name,
          expectation_kind: c.expectation_kind!,
          file: c.file!,
          start_line: c.start_line!,
          end_line: c.end_line!,
          ...(c.severity ? { severity: c.severity } : {}),
          ...(c.category ? { category: c.category } : {}),
          input: c.input,
        }));
        const config = this.buildConfig(agent, skills);
        const snapshotCases = cases.map(({ last_outcome: _drop, ...c }) => c);
        frozen = { config, cases: snapshotCases };
        return {
          provider: agent.provider,
          model: agent.model,
          promptVersion: promptVersion(agent.systemPrompt, skills.map((s) => s.body)),
          agentVersion: agent.version,
          datasetVersion: datasetVersion(frozenCases),
          agentConfigSnapshot: config,
          casesSnapshot: snapshotCases,
          caseCount: cases.length,
        };
      });
    } catch (e) {
      if (e instanceof ActiveRunExistsError) {
        throw new AppError('active_run_exists', e.message, 409, { run_id: e.runId, active_run_id: e.runId });
      }
      throw e;
    }
    // Fire and forget: the executor never throws; the HTTP reply does not wait for the run.
    void this.executor.execute(run.id, frozen!).catch((err) => log?.error({ err: String(err) }, 'eval executor crashed'));
    return run;
  }

  async getRunStatus(ws: string, id: string): Promise<EvalRun> {
    const r = await this.repo.getRunStatus(ws, id);
    if (!r) throw new NotFoundError('Eval run not found');
    return r;
  }

  async getRunDetail(ws: string, id: string): Promise<EvalRunDetail> {
    const r = await this.repo.getRunDetail(ws, id);
    if (!r) throw new NotFoundError('Eval run not found');
    return r;
  }

  async listRuns(ws: string, agentId: string, cursor?: string | null): Promise<EvalRunPage> {
    await this.requireAgent(ws, agentId);
    return this.repo.listRuns(ws, agentId, cursor);
  }

  async compare(ws: string, aId: string, bId: string): Promise<EvalCompare> {
    const [a, b] = await Promise.all([this.repo.getRunDetail(ws, aId), this.repo.getRunDetail(ws, bId)]);
    if (!a || !b) throw new NotFoundError('Eval run not found');
    if (a.agent_id !== b.agent_id) {
      throw refuse('different_agents', 'Only runs of the same agent can be compared');
    }
    return compareRuns(this.side(a), this.side(b));
  }

  async agentSummary(ws: string, agentId: string): Promise<EvalAgentSummary> {
    await this.requireAgent(ws, agentId);
    return this.repo.summary(ws, agentId);
  }

  dashboard(ws: string): Promise<EvalDashboard> {
    return this.repo.dashboard(ws);
  }

  /** AC-68: boot recovery; keeps results already persisted. */
  sweepInterrupted(): Promise<number> {
    return this.repo.failInterrupted();
  }

  // ---------------------------------------------------------------- trials (dry run, nothing persisted)

  /** Dry-runs a not-yet-saved case (the body Save would send) against the agent's current config. */
  async tryDraft(ws: string, agentId: string, body: EvalCaseCreate): Promise<EvalCaseTrial> {
    await this.requireAgent(ws, agentId);
    let input;
    if (body.source === 'manual') {
      if (parseCaseDiff(body.input.diff).files.length === 0) {
        throw new CaseInputRefusal('diff_unparseable', 'The diff could not be parsed');
      }
      validateExpectation(body.input, body);
      input = body.input;
    } else {
      const source = await this.repo.loadFindingSource(ws, body.source_finding_id);
      if (!source) throw new NotFoundError('Finding not found');
      if ((await this.findingAgentId(body.source_finding_id)) !== agentId) throw new NotFoundError('Finding not found');
      // Dry run: no duplicate / decision checks.
      input = this.derive(source).input;
      validateExpectation(input, body);
    }
    return this.trialOf(ws, agentId, {
      id: 'draft',
      name: body.name,
      expectation_kind: body.expectation_kind,
      file: body.file,
      start_line: body.start_line,
      end_line: body.end_line,
      severity: body.severity ?? null,
      category: body.category ?? null,
      input,
      source_kind: body.source,
      source_finding_id: body.source === 'finding' ? body.source_finding_id : null,
      source_pr_id: null,
      source_head_sha: null,
      status: body.status,
      notes: body.notes ?? null,
      agent_id: agentId,
      created_at: '',
      updated_at: '',
    });
  }

  /** Dry-runs a saved case on its own; no run or result row is written. */
  async trySaved(ws: string, caseId: string): Promise<EvalCaseTrial> {
    const c = await this.getCase(ws, caseId);
    if (!c.file || c.start_line === null || c.end_line === null || !c.expectation_kind) {
      throw refuse('incomplete_case', 'The case needs a file, a line range and an expectation before it can run');
    }
    if (!c.agent_id) throw refuse('incomplete_case', 'The case has no agent');
    const { last_outcome: _drop, ...frozen } = c;
    return this.trialOf(ws, c.agent_id, frozen);
  }

  private async trialOf(ws: string, agentId: string, c: Omit<EvalCase, 'last_outcome'>): Promise<EvalCaseTrial> {
    const cfg = await this.repo.loadAgentConfig(ws, agentId);
    if (!cfg) throw new NotFoundError('Agent not found');
    const config = this.buildConfig(cfg.agent, cfg.skills);
    const r: EvalRunResult = await this.executor.trial(config, c);
    return {
      passed: r.passed,
      errored: r.errored,
      error: r.error ?? null,
      matched: r.matched,
      expectation_kind: c.expectation_kind!,
      kept_findings: r.kept_findings,
      false_positive_count: r.false_positive_count,
      citation_valid_count: r.citation_valid_count,
      citation_invalid_count: r.citation_invalid_count,
      cost_usd: r.cost_usd,
      tokens_in: r.tokens_in,
      tokens_out: r.tokens_out,
      duration_ms: r.duration_ms,
      model: config.model,
      agent_version: config.agent_version,
    };
  }

  // ---------------------------------------------------------------- helpers

  /** Explicit picks only (no row spread): credentials and secrets can never enter a snapshot. */
  private buildConfig(
    agent: NonNullable<Awaited<ReturnType<EvalRepository['loadAgentConfig']>>>['agent'],
    skills: { id: string; name: string; version: number; body: string }[],
  ): EvalAgentConfigSnapshot {
    return {
      provider: agent.provider,
      model: agent.model,
      strategy: agent.strategy,
      system_prompt: agent.systemPrompt,
      output_schema: agent.outputSchema ?? null,
      agent_version: agent.version,
      skills: skills.map((s) => ({ id: s.id, name: s.name, version: s.version, body: s.body })),
      context: 'diff_only' as const,
    };
  }

  /**
   * Run details carry snapshots without the (large) diff. Cases are immutable in their input, so
   * the content hash over expectation + file list + meta still detects every real change.
   */
  private side(run: EvalRunDetail): CompareSide {
    const cases = (run.cases_snapshot as EvalCaseSnapshot[]).map((c) => ({
      id: c.id,
      name: c.name,
      hash: caseContentHash({
        id: c.id,
        name: c.name,
        expectation_kind: c.expectation_kind!,
        file: c.file!,
        start_line: c.start_line!,
        end_line: c.end_line!,
        ...(c.severity ? { severity: c.severity } : {}),
        ...(c.category ? { category: c.category } : {}),
        input: { diff: '', files: c.input.files, meta: c.input.meta },
      }),
    }));
    const { results, agent_config_snapshot: _cfg, cases_snapshot: _cases, ...light } = run;
    return {
      run: light,
      config: run.agent_config_snapshot,
      cases,
      results: results.map((r) => ({ frozen_case_id: r.frozen_case_id, passed: r.passed, errored: r.errored })),
    };
  }

  private derive(source: NonNullable<Awaited<ReturnType<EvalRepository['loadFindingSource']>>>) {
    return deriveInputFromFinding(source);
  }

  private async requireAgent(ws: string, agentId: string): Promise<void> {
    if (!(await this.container.agentsRepo.getById(ws, agentId))) throw new NotFoundError('Agent not found');
  }

  /** The agent whose review produced the finding (via the reviews repository port). */
  private async findingAgentId(findingId: string): Promise<string | null> {
    const finding = await this.container.reviewRepo.getFinding(findingId);
    if (!finding) return null;
    const review = await this.container.reviewRepo.getReview(finding.reviewId);
    return review?.agentId ?? null;
  }

  private async insert(c: Parameters<EvalRepository['insertCase']>[0]): Promise<EvalCase> {
    try {
      return await this.repo.insertCase(c);
    } catch (e) {
      if (e instanceof DuplicateCaseError) throw duplicate(e.existingId);
      throw e;
    }
  }
}
