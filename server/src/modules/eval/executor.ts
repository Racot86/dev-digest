import PQueue from 'p-queue';
import { reviewPullRequest, type ReviewInput, type ReviewOutcome, type ReviewStrategy } from '@devdigest/reviewer-core';
import type { EvalAgentConfigSnapshot, EvalCase, EvalCaseSnapshot, EvalRunResult, Provider } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { AppError } from '../../platform/errors.js';
import { CASE_TIMEOUT_MS, EVAL_CONCURRENCY, EVAL_ERROR, EVAL_TASK_TEXT, MAX_CONCURRENT_RUNS } from './constants.js';
import { parseCaseDiff } from './case-input.js';
import { aggregateRun, scoreCase } from './scoring.js';
import type { EvalExecutorRepo, FrozenCase, ScoredCase } from './types.js';

/**
 * Background eval executor. Runs ONLY against the run's frozen snapshots (handed over by the
 * service from inside the snapshot transaction), so later edits to cases, the agent or its
 * skills never affect an in-flight run (AC-27). It never writes reviews, findings or agent_runs.
 */

export type ReviewFn = (input: ReviewInput) => Promise<ReviewOutcome>;

export interface EvalLogger {
  info(obj: Record<string, unknown>, msg: string): void;
  warn(obj: Record<string, unknown>, msg: string): void;
  error(obj: Record<string, unknown>, msg: string): void;
}

export interface RunSnapshots {
  config: EvalAgentConfigSnapshot;
  /** Full frozen cases (input diff included). */
  cases: Omit<EvalCase, 'last_outcome'>[];
}

export interface EvalExecutorDeps {
  container: Container;
  repo: EvalExecutorRepo;
  reviewFn?: ReviewFn;
  log?: EvalLogger;
}

const noopLog: EvalLogger = { info() {}, warn() {}, error() {} };

/** Raw message for server-side logs only (bounded, no stack). Never stored or returned. */
const reason = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 500);

/** Thrown by `withTimeout`; maps to the fixed `timeout` reason. */
export class CaseTimeoutError extends Error {}

/** Process-wide cap on concurrent single-case trials (they hold an HTTP request open). */
const trialSlots = new PQueue({ concurrency: EVAL_CONCURRENCY });

/** Process-wide cap on concurrently executing runs; the rest wait (their DB status stays `queued`). */
const runSlots = new PQueue({ concurrency: MAX_CONCURRENT_RUNS });

/**
 * Rejects after `ms`. The underlying provider call is NOT cancelled (no cancellation hook in the
 * engine): its late result is ignored and its late rejection swallowed.
 */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, rej) => {
    timer = setTimeout(() => rej(new CaseTimeoutError(`case timed out after ${Math.round(ms / 1000)}s`)), ms);
  });
  p.catch(() => {});
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

export class EvalExecutor {
  private readonly reviewFn: ReviewFn;
  private readonly log: EvalLogger;

  constructor(private readonly deps: EvalExecutorDeps) {
    this.reviewFn = deps.reviewFn ?? reviewPullRequest;
    this.log = deps.log ?? noopLog;
  }

  /** Never throws: every failure ends in `failRun`. Waits for a global run slot first (S2). */
  async execute(runId: string, snap: RunSnapshots): Promise<void> {
    await runSlots.add(() => this.executeNow(runId, snap));
  }

  /**
   * Dry run of ONE case: resolves the provider, scores the case and returns the result. Writes
   * nothing (no run row, no result row). A missing credential is a 422; case failures come back
   * as an `errored` result like in a real run.
   */
  async trial(config: EvalAgentConfigSnapshot, c: RunSnapshots['cases'][number]): Promise<EvalRunResult> {
    let llm;
    try {
      llm = await this.deps.container.llm(config.provider as Provider);
    } catch (e) {
      this.log.warn({ err: reason(e) }, 'eval trial failed: provider not configured');
      throw new AppError('missing_api_key', 'The provider has no API key configured', 422, { reason: 'missing_api_key' });
    }
    const resolved = llm;
    const out = await trialSlots.add(() => this.runCase(config, resolved, c));
    if (!out) throw new AppError('internal_error', 'Trial did not run', 500);
    return out.result;
  }

  private async executeNow(runId: string, snap: RunSnapshots): Promise<void> {
    const { repo, container } = this.deps;
    const started = Date.now();
    try {
      // AC-30: fail fast, before any case, when the provider has no credentials.
      let llm;
      try {
        llm = await container.llm(snap.config.provider as Provider);
      } catch (e) {
        await repo.failRun(runId, EVAL_ERROR.missingApiKey);
        this.log.warn({ runId, err: reason(e) }, 'eval run failed: provider not configured');
        return;
      }

      await repo.markRunning(runId);
      const queue = new PQueue({ concurrency: EVAL_CONCURRENCY });
      const scored: ScoredCase[] = [];
      let tokensIn = 0;
      let tokensOut = 0;

      // On the first failure stop scheduling paid LLM calls for a run that is about to fail.
      await Promise.all(
        snap.cases.map((c) =>
          queue.add(async () => {
            const { result, scoredCase } = await this.runCase(snap.config, llm, c);
            await repo.recordCaseResult(runId, result);
            scored.push(scoredCase);
            tokensIn += result.tokens_in;
            tokensOut += result.tokens_out;
          }),
        ),
      ).catch((e: unknown) => {
        queue.clear();
        throw e;
      });

      const agg = aggregateRun(scored);
      await repo.finishRun(runId, {
        status: agg.status,
        metrics: agg.metrics,
        costUsd: agg.costUsd,
        tokensIn,
        tokensOut,
        durationMs: Date.now() - started,
        error: agg.error ?? null,
      });
      // Counts and durations only: never diff text.
      this.log.info(
        { runId, status: agg.status, cases: scored.length, errored: agg.metrics.cases_errored, ms: Date.now() - started },
        'eval run finished',
      );
    } catch (e) {
      this.log.error({ runId, err: reason(e) }, 'eval run crashed');
      await repo.failRun(runId, EVAL_ERROR.internalError).catch(() => {});
    }
  }

  private async runCase(
    config: EvalAgentConfigSnapshot,
    llm: Awaited<ReturnType<Container['llm']>>,
    c: RunSnapshots['cases'][number],
  ): Promise<{ result: EvalRunResult; scoredCase: ScoredCase }> {
    const frozen: FrozenCase = {
      id: c.id,
      name: c.name,
      expectation_kind: c.expectation_kind!,
      file: c.file!,
      start_line: c.start_line!,
      end_line: c.end_line!,
      ...(c.severity ? { severity: c.severity } : {}),
      ...(c.category ? { category: c.category } : {}),
      input: c.input,
    };
    const snapshot = c as unknown as EvalCaseSnapshot;
    const t0 = Date.now();
    const base = { frozen_case_id: c.id, case_deleted: false, case_snapshot: snapshot };

    try {
      const diff = parseCaseDiff(c.input.diff);
      const meta = c.input.meta;
      // Diff-only context (AC-26): no extra context sections, and nothing but the fixed task text
      // plus the PR title/body (inside the engine's untrusted framing) reaches the prompt (AC-26a).
      const outcome = await withTimeout(
        this.reviewFn({
          systemPrompt: config.system_prompt,
          model: config.model,
          strategy: config.strategy as ReviewStrategy,
          ...(config.skills.length ? { skills: config.skills.map((s) => s.body) } : {}),
          diff,
          llm,
          task: EVAL_TASK_TEXT,
          prDescription: `Title: ${meta.title ?? ''}\n\n${meta.body ?? ''}`,
        }),
        CASE_TIMEOUT_MS,
      );
      const kept = outcome.review.findings;
      const score = scoreCase(frozen, { kept, dropped: outcome.dropped });
      const costUsd = outcome.costUsd ?? null;
      return {
        result: {
          ...base,
          kept_findings: kept,
          dropped_findings: outcome.dropped,
          matched: score.matched,
          matched_finding_ids: score.matchedFindingIds,
          false_positive_count: score.falsePositiveCount,
          duplicate_count: score.duplicateCount,
          unlabelled_count: score.unlabelledCount,
          citation_valid_count: score.citationValidCount,
          citation_invalid_count: score.citationInvalidCount,
          passed: score.passed,
          errored: false,
          error: null,
          cost_usd: costUsd,
          tokens_in: outcome.tokensIn,
          tokens_out: outcome.tokensOut,
          duration_ms: Date.now() - t0,
        },
        scoredCase: { frozenCaseId: c.id, expectationKind: frozen.expectation_kind, score, errored: false, costUsd },
      };
    } catch (e) {
      // Usage of a failed / timed-out call is unknown, so its cost is null (AC-42).
      this.log.warn({ caseId: c.id, err: reason(e) }, 'eval case errored');
      const error = e instanceof CaseTimeoutError ? EVAL_ERROR.timeout : EVAL_ERROR.providerError;
      return {
        result: {
          ...base,
          kept_findings: [],
          dropped_findings: [],
          matched: false,
          matched_finding_ids: [],
          false_positive_count: 0,
          duplicate_count: 0,
          unlabelled_count: 0,
          citation_valid_count: 0,
          citation_invalid_count: 0,
          passed: false,
          errored: true,
          error,
          cost_usd: null,
          tokens_in: 0,
          tokens_out: 0,
          duration_ms: Date.now() - t0,
        },
        scoredCase: { frozenCaseId: c.id, expectationKind: frozen.expectation_kind, score: null, errored: true, error, costUsd: null },
      };
    }
  }
}
