// Covers: shared hermetic doubles for the eval test files (no Postgres, no network, no model).
//   - ScriptedLLM: an LLMProvider that returns per-call scripted reviews, counts calls, can fail or
//     hold calls behind a gate, and captures the assembled messages.
//   - EvalStore + buildFakeEvalRepository: an in-memory stand-in for EvalRepository (the DB boundary).
//   - fakeContainer: just the container surface the eval service / executor touch.
import type {
  ChatMessage,
  CompletionRequest,
  CompletionResult,
  EvalAgentConfigSnapshot,
  EvalAgentSummary,
  EvalCase,
  EvalDashboard,
  EvalRun,
  EvalRunDetail,
  EvalRunMetrics,
  EvalRunPage,
  EvalRunResult,
  Finding,
  LLMProvider,
  ModelInfo,
  StructuredRequest,
  StructuredResult,
} from '@devdigest/shared';
import type { Container } from '../../src/platform/container.js';
import type { FindingSource } from '../../src/modules/eval/case-input.js';
import type {
  CaseInsert,
  CaseUpdate,
  RunFinish,
  RunSnapshotInput,
  RunSnapshotValues,
} from '../../src/modules/eval/repository.js';

export const WS_A = '00000000-0000-4000-8000-00000000000a';
export const WS_B = '00000000-0000-4000-8000-00000000000b';

/** A 3-line new-side hunk: new-side lines 1..3 are valid expectation targets. */
export const SIMPLE_DIFF = [
  'diff --git a/a.ts b/a.ts',
  '--- a/a.ts',
  '+++ b/a.ts',
  '@@ -1,2 +1,3 @@',
  ' a',
  '+b',
  ' c',
].join('\n');

export const finding = (
  id: string,
  file: string,
  start: number,
  end: number,
  over: Partial<Finding> = {},
): Finding => ({
  id,
  severity: 'WARNING',
  category: 'bug',
  title: `title ${id}`,
  file,
  start_line: start,
  end_line: end,
  rationale: 'because',
  confidence: 0.9,
  ...over,
});

// ------------------------------------------------------------------ scripted LLM

export interface ScriptedReview {
  findings?: Finding[];
  verdict?: 'approve' | 'comment' | 'request_changes';
  summary?: string;
  score?: number;
}

export interface ScriptedLLMOptions {
  /** Output for the n-th (0-based) structured call. Default: no findings. */
  respond?: (callIndex: number, req: StructuredRequest<unknown>) => ScriptedReview | Promise<ScriptedReview>;
  /** Per-call cost; `null` models an unpriced call. Default 0.001. */
  costUsd?: number | null | ((callIndex: number) => number | null);
  /** 0-based call indexes that throw instead of answering. */
  failOn?: number[];
}

export class ScriptedLLM implements LLMProvider {
  readonly id = 'openrouter' as const;
  readonly requests: StructuredRequest<unknown>[] = [];
  /** Calls to anything other than `completeStructured` (scoring must never cause these). */
  otherCalls = 0;
  private gateFrom: number | null = null;
  private gate: Promise<void> | null = null;
  private openGate: (() => void) | null = null;

  constructor(private readonly opts: ScriptedLLMOptions = {}) {}

  get calls(): number {
    return this.requests.length;
  }

  /** Calls with index >= n wait until `release()`. */
  holdFrom(n: number): void {
    this.gateFrom = n;
    this.gate = new Promise<void>((res) => {
      this.openGate = res;
    });
  }

  release(): void {
    this.openGate?.();
  }

  messages(i: number): ChatMessage[] {
    return this.requests[i]!.messages;
  }
  systemMessage(i: number): string {
    return this.messages(i).find((m) => m.role === 'system')!.content as string;
  }
  userMessage(i: number): string {
    return this.messages(i).find((m) => m.role === 'user')!.content as string;
  }

  async listModels(): Promise<ModelInfo[]> {
    this.otherCalls += 1;
    return [];
  }
  async complete(_req: CompletionRequest): Promise<CompletionResult> {
    this.otherCalls += 1;
    throw new Error('ScriptedLLM.complete is not scripted');
  }
  async embed(_texts: string[]): Promise<number[][]> {
    this.otherCalls += 1;
    return [];
  }

  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const index = this.requests.length;
    this.requests.push(req as StructuredRequest<unknown>);
    if (this.gate && this.gateFrom !== null && index >= this.gateFrom) await this.gate;
    if (this.opts.failOn?.includes(index)) throw new Error('provider exploded');
    const out = (await this.opts.respond?.(index, req as StructuredRequest<unknown>)) ?? {};
    const body = { verdict: 'comment', summary: 'scripted', score: 80, findings: [], ...out };
    const cost = this.opts.costUsd;
    const costUsd = typeof cost === 'function' ? cost(index) : cost === undefined ? 0.001 : cost;
    return {
      data: req.schema.parse(body),
      model: req.model,
      tokensIn: 10,
      tokensOut: 5,
      costUsd,
      raw: JSON.stringify(body),
      attempts: 1,
    };
  }
}

// ------------------------------------------------------------------ in-memory store

export interface AgentRec {
  id: string;
  workspaceId: string;
  name: string;
  provider: 'openai' | 'anthropic' | 'openrouter';
  model: string;
  strategy: string;
  systemPrompt: string;
  outputSchema: unknown;
  version: number;
  skillIds: string[];
  /** A credential-like field that must never reach a snapshot (AC-65). */
  apiKeyRef: string;
}
export interface SkillRec {
  id: string;
  workspaceId: string;
  name: string;
  version: number;
  body: string;
  enabled: boolean;
}
export type CaseRec = EvalCase & { workspaceId: string };
export interface RunRec {
  id: string;
  workspaceId: string;
  agentId: string;
  status: EvalRun['status'];
  provider: string;
  model: string;
  promptVersion: string;
  agentVersion: number;
  datasetVersion: string;
  config: EvalAgentConfigSnapshot;
  casesSnapshot: unknown[];
  caseCount: number;
  progressDone: number;
  metrics: EvalRunMetrics | null;
  costUsd: number | null;
  tokensIn: number;
  tokensOut: number;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  error: string | null;
}
export interface SourceRec {
  workspaceId: string;
  agentId: string;
  source: FindingSource;
}

const BASE_MS = Date.parse('2026-12-01T00:00:00.000Z');

export class EvalStore {
  agents = new Map<string, AgentRec>();
  skills = new Map<string, SkillRec>();
  cases = new Map<string, CaseRec>();
  runs = new Map<string, RunRec>();
  results = new Map<string, EvalRunResult[]>();
  sources = new Map<string, SourceRec>();
  /** Simulates losing the duplicate-source race: the pre-check misses, the insert collides. */
  racing = false;
  private seq = 0;
  private ticks = 0;

  /** Deterministic uuid-v4-shaped ids. */
  id(): string {
    this.seq += 1;
    return `00000000-0000-4000-8000-${String(this.seq).padStart(12, '0')}`;
  }

  /** Strictly increasing fake clock (1 s per call): no real time is ever read. */
  now(): string {
    this.ticks += 1;
    return new Date(BASE_MS + this.ticks * 1000).toISOString();
  }

  addAgent(workspaceId: string, over: Partial<AgentRec> = {}): AgentRec {
    const a: AgentRec = {
      id: this.id(),
      workspaceId,
      name: 'Security Reviewer',
      provider: 'openrouter',
      model: 'scripted/model-1',
      strategy: 'single-pass',
      systemPrompt: 'ORIGINAL PROMPT: review for security issues.',
      outputSchema: null,
      version: 1,
      skillIds: [],
      apiKeyRef: 'sk-test-SECRET-do-not-leak',
      ...over,
    };
    this.agents.set(a.id, a);
    return a;
  }

  addSkill(workspaceId: string, over: Partial<SkillRec> = {}): SkillRec {
    const s: SkillRec = {
      id: this.id(),
      workspaceId,
      name: 'Skill',
      version: 1,
      body: 'SKILL BODY: prefer parameterized queries.',
      enabled: true,
      ...over,
    };
    this.skills.set(s.id, s);
    return s;
  }

  addCase(workspaceId: string, agentId: string, over: Partial<EvalCase> = {}): CaseRec {
    const at = this.now();
    const c: CaseRec = {
      id: this.id(),
      workspaceId,
      agent_id: agentId,
      name: 'case',
      expectation_kind: 'must_find',
      file: 'a.ts',
      start_line: 2,
      end_line: 2,
      severity: null,
      category: null,
      input: {
        diff: SIMPLE_DIFF,
        files: [{ path: 'a.ts', status: 'modified', additions: 1, deletions: 0 }],
        meta: { title: 'PR title', body: null },
      },
      source_kind: 'manual',
      source_finding_id: null,
      source_pr_id: null,
      source_head_sha: null,
      status: 'active',
      notes: null,
      created_at: at,
      updated_at: at,
      last_outcome: null,
      ...over,
    };
    this.cases.set(c.id, c);
    return c;
  }

  addFinding(
    workspaceId: string,
    agentId: string,
    over: Partial<FindingSource> & { id?: string } = {},
  ): FindingSource {
    const id = over.id ?? this.id();
    const source: FindingSource = {
      finding: { id, file: 'a.ts', start_line: 2, end_line: 2, severity: 'WARNING', category: 'bug', title: 'Finding title' },
      decision: 'accepted',
      pr: { id: this.id(), number: 7, title: 'PR title', body: null, headSha: 'h2', lastReviewedSha: 'h1' },
      repoFullName: 'o/r',
      files: [{ path: 'a.ts', additions: 1, deletions: 0, patch: '@@ -1,2 +1,3 @@\n a\n+b\n c' }],
      ...over,
    };
    source.finding = { ...source.finding, id };
    this.sources.set(id, { workspaceId, agentId, source });
    return source;
  }

  addRunningRun(workspaceId: string, agentId: string): RunRec {
    const agent = this.agents.get(agentId)!;
    const r: RunRec = {
      id: this.id(),
      workspaceId,
      agentId,
      status: 'running',
      provider: agent.provider,
      model: agent.model,
      promptVersion: 'pv',
      agentVersion: agent.version,
      datasetVersion: 'dv',
      config: {
        provider: agent.provider,
        model: agent.model,
        strategy: agent.strategy,
        system_prompt: agent.systemPrompt,
        output_schema: null,
        agent_version: agent.version,
        skills: [],
        context: 'diff_only',
      },
      casesSnapshot: [],
      caseCount: 2,
      progressDone: 1,
      metrics: null,
      costUsd: null,
      tokensIn: 0,
      tokensOut: 0,
      startedAt: this.now(),
      finishedAt: null,
      durationMs: null,
      error: null,
    };
    this.runs.set(r.id, r);
    return r;
  }
}

// ------------------------------------------------------------------ in-memory repository

const stripDiff = (snap: any) => {
  if (!snap || typeof snap !== 'object') return snap;
  const { diff: _drop, ...input } = snap.input ?? {};
  return { ...snap, input };
};

export interface RepoErrors {
  DuplicateCaseError: new (existingId: string) => Error;
  ActiveRunExistsError: new (runId: string) => Error;
  NotFoundError: new (message: string) => Error;
}

/**
 * Builds an in-memory class with the public surface of `EvalRepository`. The error classes are
 * injected (the real ones) so the service's `instanceof` checks behave exactly as in production.
 */
export function buildFakeEvalRepository(errs: RepoErrors) {
  return class FakeEvalRepository {
    constructor(readonly store: EvalStore) {}

    caseDto(c: CaseRec): EvalCase {
      const { workspaceId: _ws, ...dto } = structuredClone(c);
      return dto;
    }

    runDto(r: RunRec): EvalRun {
      return {
        id: r.id,
        agent_id: r.agentId,
        agent_name: this.store.agents.get(r.agentId)?.name ?? '',
        status: r.status,
        provider: r.provider,
        model: r.model,
        prompt_version: r.promptVersion,
        agent_version: r.agentVersion,
        dataset_version: r.datasetVersion,
        case_count: r.caseCount,
        trials: 1,
        metrics: r.metrics ? { ...r.metrics } : null,
        cost_usd: r.costUsd,
        tokens_in: r.tokensIn,
        tokens_out: r.tokensOut,
        started_at: r.startedAt,
        finished_at: r.finishedAt,
        duration_ms: r.durationMs,
        progress: { done: r.progressDone, total: r.caseCount },
        error: r.error,
      };
    }

    // ---- cases
    async insertCase(c: CaseInsert): Promise<EvalCase> {
      const prov = c.provenance;
      if (prov && this.store.racing) {
        const existing = [...this.store.cases.values()].find(
          (x) => x.agent_id === c.agentId && x.source_finding_id === prov.sourceFindingId,
        );
        if (existing) throw new errs.DuplicateCaseError(existing.id);
      }
      const b = c.body;
      const rec = this.store.addCase(c.workspaceId, c.agentId, {
        name: b.name,
        expectation_kind: b.expectation_kind,
        file: b.file,
        start_line: b.start_line,
        end_line: b.end_line,
        severity: b.severity ?? null,
        category: b.category ?? null,
        notes: b.notes ?? null,
        status: b.status,
        input: structuredClone(c.input),
        source_kind: prov ? 'finding' : 'manual',
        source_finding_id: prov?.sourceFindingId ?? null,
        source_pr_id: prov?.sourcePrId ?? null,
        source_head_sha: prov?.sourceHeadSha ?? null,
      });
      return this.caseDto(rec);
    }

    async findCaseBySourceFinding(ws: string, agentId: string, findingId: string): Promise<EvalCase | null> {
      if (this.store.racing) return null;
      const c = [...this.store.cases.values()].find(
        (x) => x.workspaceId === ws && x.agent_id === agentId && x.source_finding_id === findingId,
      );
      return c ? this.caseDto(c) : null;
    }

    async getCase(ws: string, id: string): Promise<EvalCase | null> {
      const c = this.store.cases.get(id);
      return c && c.workspaceId === ws ? this.caseDto(c) : null;
    }

    async listCases(ws: string, agentId: string): Promise<EvalCase[]> {
      return [...this.store.cases.values()]
        .filter((c) => c.workspaceId === ws && c.agent_id === agentId)
        .map((c) => this.caseDto(c));
    }

    async updateCase(ws: string, id: string, patch: CaseUpdate): Promise<EvalCase | null> {
      const c = this.store.cases.get(id);
      if (!c || c.workspaceId !== ws) return null;
      Object.assign(c, patch, { updated_at: this.store.now() });
      return this.caseDto(c);
    }

    async deleteCase(ws: string, id: string): Promise<boolean> {
      const c = this.store.cases.get(id);
      if (!c || c.workspaceId !== ws) return false;
      this.store.cases.delete(id);
      return true;
    }

    async loadFindingSource(ws: string, findingId: string): Promise<FindingSource | null> {
      const s = this.store.sources.get(findingId);
      return s && s.workspaceId === ws ? structuredClone(s.source) : null;
    }

    async loadAgentConfig(ws: string, agentId: string) {
      const agent = this.store.agents.get(agentId);
      if (!agent || agent.workspaceId !== ws) return null;
      const skills = agent.skillIds
        .map((id) => this.store.skills.get(id))
        .filter((s): s is SkillRec => !!s && s.workspaceId === ws && s.enabled)
        .map((s) => ({ id: s.id, name: s.name, version: s.version, body: s.body }));
      return { agent: structuredClone(agent) as never, skills };
    }

    // ---- runs
    async createRunWithSnapshot(
      ws: string,
      agentId: string,
      build: (snap: RunSnapshotInput) => RunSnapshotValues,
      caseLimit = 101,
    ): Promise<EvalRun> {
      const agent = this.store.agents.get(agentId);
      if (!agent || agent.workspaceId !== ws) throw new errs.NotFoundError('Agent not found');
      const active = [...this.store.runs.values()].find(
        (r) => r.agentId === agentId && (r.status === 'queued' || r.status === 'running'),
      );
      if (active) throw new errs.ActiveRunExistsError(active.id);
      // Workspace-scoped skill join, link order (AC-23a).
      const skills = agent.skillIds
        .map((id) => this.store.skills.get(id))
        .filter((s): s is SkillRec => !!s && s.workspaceId === ws && s.enabled)
        .map((s) => ({ id: s.id, name: s.name, version: s.version, body: s.body }));
      const cases = [...this.store.cases.values()]
        .filter(
          (c) =>
            c.workspaceId === ws &&
            c.agent_id === agentId &&
            c.status === 'active' &&
            c.expectation_kind !== null &&
            c.file !== null &&
            c.start_line !== null &&
            c.end_line !== null,
        )
        .sort((a, b) => (a.id < b.id ? -1 : 1))
        .slice(0, caseLimit)
        .map((c) => this.caseDto(c));
      const v = build({ agent: structuredClone(agent) as never, skills: structuredClone(skills), cases });
      const run: RunRec = {
        id: this.store.id(),
        workspaceId: ws,
        agentId,
        status: 'queued',
        provider: v.provider,
        model: v.model,
        promptVersion: v.promptVersion,
        agentVersion: v.agentVersion,
        datasetVersion: v.datasetVersion,
        config: structuredClone(v.agentConfigSnapshot),
        casesSnapshot: structuredClone(v.casesSnapshot as unknown[]),
        caseCount: v.caseCount,
        progressDone: 0,
        metrics: null,
        costUsd: null,
        tokensIn: 0,
        tokensOut: 0,
        startedAt: this.store.now(),
        finishedAt: null,
        durationMs: null,
        error: null,
      };
      this.store.runs.set(run.id, run);
      return this.runDto(run);
    }

    async markRunning(runId: string): Promise<void> {
      const r = this.store.runs.get(runId);
      if (r && r.status === 'queued') r.status = 'running';
    }

    async recordCaseResult(runId: string, r: EvalRunResult): Promise<boolean> {
      const list = this.store.results.get(runId) ?? [];
      if (list.some((x) => x.frozen_case_id === r.frozen_case_id)) return false;
      list.push({ ...structuredClone(r), id: this.store.id(), case_snapshot: stripDiff(r.case_snapshot) });
      this.store.results.set(runId, list);
      const run = this.store.runs.get(runId);
      if (run) run.progressDone += 1;
      return true;
    }

    async finishRun(runId: string, f: RunFinish): Promise<void> {
      const r = this.store.runs.get(runId);
      if (!r || (r.status !== 'queued' && r.status !== 'running')) return;
      Object.assign(r, {
        status: f.status,
        metrics: f.metrics ?? null,
        costUsd: f.costUsd,
        tokensIn: f.tokensIn,
        tokensOut: f.tokensOut,
        durationMs: f.durationMs,
        error: f.error ?? null,
        finishedAt: this.store.now(),
      });
    }

    async failRun(runId: string, error: string): Promise<void> {
      const r = this.store.runs.get(runId);
      if (!r || (r.status !== 'queued' && r.status !== 'running')) return;
      Object.assign(r, { status: 'failed', error, finishedAt: this.store.now() });
    }

    async failInterrupted(): Promise<number> {
      let n = 0;
      for (const r of this.store.runs.values()) {
        if (r.status === 'queued' || r.status === 'running') {
          Object.assign(r, { status: 'failed', error: 'interrupted', finishedAt: this.store.now() });
          n += 1;
        }
      }
      return n;
    }

    async getRunStatus(ws: string, id: string): Promise<EvalRun | null> {
      const r = this.store.runs.get(id);
      return r && r.workspaceId === ws ? this.runDto(r) : null;
    }

    async listRuns(ws: string, agentId: string): Promise<EvalRunPage> {
      const items = [...this.store.runs.values()]
        .filter((r) => r.workspaceId === ws && r.agentId === agentId)
        .reverse()
        .map((r) => this.runDto(r));
      return { items, next_cursor: null };
    }

    async listResults(runId: string): Promise<EvalRunResult[]> {
      return (this.store.results.get(runId) ?? []).map((r) => ({
        ...structuredClone(r),
        case_deleted: !this.store.cases.has(r.frozen_case_id),
      }));
    }

    async getRunDetail(ws: string, id: string): Promise<EvalRunDetail | null> {
      const r = this.store.runs.get(id);
      if (!r || r.workspaceId !== ws) return null;
      return {
        ...this.runDto(r),
        agent_config_snapshot: structuredClone(r.config),
        cases_snapshot: r.casesSnapshot.map((c) => stripDiff(structuredClone(c))),
        results: await this.listResults(id),
      };
    }

    async summary(ws: string, agentId: string): Promise<EvalAgentSummary> {
      const done = [...this.store.runs.values()].filter(
        (r) => r.workspaceId === ws && r.agentId === agentId && r.status === 'done',
      );
      const latest = done[done.length - 1];
      return { latest_done: latest ? this.runDto(latest) : null, previous_same_dataset_done: null, trend: [] };
    }

    async dashboard(ws: string): Promise<EvalDashboard> {
      const recent = [...this.store.runs.values()].filter((r) => r.workspaceId === ws).map((r) => this.runDto(r));
      return { agents: [], recent_runs: recent };
    }
  };
}

export type FakeEvalRepository = InstanceType<ReturnType<typeof buildFakeEvalRepository>>;

// ------------------------------------------------------------------ container

export interface FakeContainerOptions {
  /** When true, resolving the provider throws like a missing API key (AC-30). */
  noKey?: boolean;
}

/** Only the container surface the eval service / executor / routes use. */
export function fakeContainer(store: EvalStore, llm: ScriptedLLM, opts: FakeContainerOptions = {}): Container {
  const agentRow = (ws: string, id: string) => {
    const a = store.agents.get(id);
    return a && a.workspaceId === ws ? a : undefined;
  };
  return {
    db: store,
    auth: {
      currentUser: async () => ({ id: 'user-1' }),
      currentWorkspace: async (req?: { headers?: Record<string, string | string[] | undefined> }) => ({
        id: (req?.headers?.['x-ws'] as string | undefined) ?? WS_A,
      }),
    },
    llm: async () => {
      if (opts.noKey) throw new Error('OPENROUTER_API_KEY is not configured');
      return llm;
    },
    agentsRepo: { getById: async (ws: string, id: string) => agentRow(ws, id) },
    reviewRepo: {
      getFinding: async (id: string) => (store.sources.has(id) ? { id, reviewId: `review-${id}` } : undefined),
      getReview: async (reviewId: string) => {
        const s = store.sources.get(reviewId.replace('review-', ''));
        return s ? { id: reviewId, agentId: s.agentId } : undefined;
      },
    },
  } as unknown as Container;
}
