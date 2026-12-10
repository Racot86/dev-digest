import { PrBrief, type FeatureModelChoice, type FeatureModelId, type PrBriefResponse } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { AppError, ExternalServiceError, NotFoundError } from '../../platform/errors.js';
import { TimeoutError, withTimeout } from '../../platform/resilience.js';
import { resolveFeatureModel } from '../settings/feature-models.js';
import { BRIEF_MODEL_TIMEOUT_MS } from './constants.js';
import { createBriefFacts } from './facts.js';
import { buildValidPaths, groundModelOutput } from './grounding.js';
import { buildBriefInput } from './prompt.js';
import { getBriefJson, loadBriefPr, upsertBrief } from './repository.js';
import { BriefModelOutput } from './schemas.js';
import type { BriefFacts, BriefLogger } from './types.js';

export type BriefServiceContainer = Pick<
  Container,
  'db' | 'repoIntel' | 'config' | 'github' | 'git' | 'agentsRepo' | 'llm'
>;

/** Seams for hermetic tests; production defaults are wired below. */
export interface BriefServiceDeps {
  facts?: BriefFacts;
  resolveModel?: (ws: string, id: FeatureModelId) => Promise<FeatureModelChoice>;
  now?: () => Date;
}

/**
 * Brief orchestration. `read` never calls a model. `generate` makes exactly ONE
 * structured call and writes nothing unless the whole result validates.
 */
export class BriefService {
  private readonly facts: BriefFacts;
  private readonly resolveModel: NonNullable<BriefServiceDeps['resolveModel']>;
  private readonly now: () => Date;
  /** Single-flight guard: concurrent generates for one PR share one model call. */
  private readonly inFlight = new Map<string, Promise<PrBriefResponse>>();

  constructor(
    private readonly container: BriefServiceContainer,
    deps: BriefServiceDeps = {},
  ) {
    this.facts = deps.facts ?? createBriefFacts(container);
    this.resolveModel =
      deps.resolveModel ?? ((ws, id) => resolveFeatureModel(container as Container, ws, id));
    this.now = deps.now ?? (() => new Date());
  }

  async read(workspaceId: string, prId: string, log: BriefLogger): Promise<PrBriefResponse> {
    const pr = await loadBriefPr(this.container.db, workspaceId, prId);
    if (!pr) throw new NotFoundError('Pull request not found');

    const parsed = PrBrief.safeParse(await getBriefJson(this.container.db, workspaceId, prId));
    if (!parsed.success) {
      log.warn({ prId }, 'brief: stored brief missing or malformed');
      return { brief: null, stale: false };
    }
    return { brief: parsed.data, stale: parsed.data.head_sha !== pr.headSha };
  }

  generate(workspaceId: string, prId: string, log: BriefLogger): Promise<PrBriefResponse> {
    const key = `${workspaceId}:${prId}`;
    const existing = this.inFlight.get(key);
    if (existing) return existing;
    const run = this.doGenerate(workspaceId, prId, log).finally(() => {
      this.inFlight.delete(key);
    });
    this.inFlight.set(key, run);
    return run;
  }

  private async doGenerate(workspaceId: string, prId: string, log: BriefLogger): Promise<PrBriefResponse> {
    const started = Date.now();
    const pr = await loadBriefPr(this.container.db, workspaceId, prId);
    if (!pr) throw new NotFoundError('Pull request not found');

    const facts = await this.facts.collect(workspaceId, pr, log);
    const { provider, model } = await this.resolveModel(workspaceId, 'risk_brief');
    const llm = await this.container.llm(provider);
    const input = buildBriefInput(facts);

    let result;
    try {
      result = await withTimeout(
        llm.completeStructured({
          model,
          schema: BriefModelOutput,
          schemaName: 'PrBrief',
          messages: input.messages,
          temperature: 0.1,
          timeoutMs: BRIEF_MODEL_TIMEOUT_MS,
          maxRetries: 0,
        }),
        BRIEF_MODEL_TIMEOUT_MS,
      );
    } catch (err) {
      log.warn({ prId, provider, model, err: err instanceof Error ? err.name : 'unknown' }, 'brief: model call failed');
      if (err instanceof TimeoutError) {
        throw new AppError('brief_timeout', 'Brief generation timed out', 504);
      }
      throw new ExternalServiceError('Brief generation failed');
    }

    log.info(
      {
        feature: 'risk_brief',
        provider,
        model,
        prId,
        estInputTokens: input.estTokens,
        tokensIn: result.tokensIn,
        tokensOut: result.tokensOut,
        costUsd: result.costUsd,
        attempts: result.attempts,
        trimmed: input.trimmed,
        durationMs: Date.now() - started,
      },
      'brief: model call',
    );

    const grounded = groundModelOutput(result.data, buildValidPaths(pr.files, facts.blast));
    log.info(
      { prId, droppedPaths: grounded.droppedPaths, dropped: grounded.dropped, capped: grounded.capped },
      'brief: grounding',
    );

    const missing = [...facts.missing];
    if (input.overBudget) missing.push({ source: 'over_budget', reason: 'truncated' });

    const composed = PrBrief.safeParse({
      summary: grounded.summary,
      review_focus: grounded.review_focus,
      risks: { risks: grounded.risks },
      intent: facts.intent,
      blast: facts.blast,
      history: { history: [] },
      head_sha: pr.headSha,
      generated_at: this.now().toISOString(),
      model: { provider, model },
      missing_context: missing,
      dropped: grounded.dropped,
    });
    if (!composed.success) {
      log.warn({ prId, issues: composed.error.issues.map((i) => i.path.join('.')) }, 'brief: composed brief invalid');
      throw new ExternalServiceError('Brief generation failed');
    }

    await upsertBrief(this.container.db, workspaceId, prId, composed.data);
    return { brief: composed.data, stale: false };
  }
}
