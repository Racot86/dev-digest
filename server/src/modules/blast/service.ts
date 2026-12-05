import type { BlastRadius, PrHistory } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { NotFoundError } from '../../platform/errors.js';
import {
  HISTORY_CACHE_MAX_ENTRIES,
  HISTORY_CACHE_TTL_MS,
  HISTORY_FETCH_CONCURRENCY,
  HISTORY_MAX_ITEMS,
  HISTORY_SCAN_LIMIT,
} from './constants.js';
import { buildHistory, type HistoryCandidate } from './history.js';
import { deriveIndexReason, toBlastRadius } from './map.js';
import {
  loadBlastInputs,
  loadHistoryInputs,
  type BlastInputs,
  type HistoryInputs,
} from './repository.js';

/** Minimal logger surface (a Fastify `req.log` satisfies it). */
export interface BlastLogger {
  info(obj: object, msg: string): void;
  warn(obj: object, msg: string): void;
}

export type BlastServiceContainer = Pick<Container, 'db' | 'repoIntel' | 'config' | 'github'>;

export interface BlastServiceDeps {
  loadInputs?: (db: Container['db'], ws: string, prId: string) => Promise<BlastInputs | null>;
  loadHistoryInputs?: (
    db: Container['db'],
    ws: string,
    prId: string,
  ) => Promise<HistoryInputs | null>;
  /** Clock, injectable for cache tests. */
  now?: () => number;
}

const noopLog: BlastLogger = { info: () => undefined, warn: () => undefined };

/**
 * Blast-radius orchestration: load PR inputs -> ONE `getBlastRadius` call ->
 * ONE `getIndexState` call -> pure mapper. Also serves "prior PRs touching
 * these files" from GitHub (best-effort, cached in memory).
 */
export class BlastService {
  private readonly loadInputs;
  private readonly loadHistory;
  private readonly now: () => number;
  private readonly historyCache = new Map<string, { at: number; value: PrHistory }>();
  /** One GitHub scan per key at a time: concurrent requests share it. */
  private readonly historyInFlight = new Map<string, Promise<PrHistory>>();

  constructor(
    private readonly container: BlastServiceContainer,
    deps: BlastServiceDeps = {},
  ) {
    this.loadInputs = deps.loadInputs ?? loadBlastInputs;
    this.loadHistory = deps.loadHistoryInputs ?? loadHistoryInputs;
    this.now = deps.now ?? Date.now;
  }

  async getForPr(workspaceId: string, prId: string, log: BlastLogger = noopLog): Promise<BlastRadius> {
    const started = this.now();
    const { db, repoIntel, config } = this.container;
    const inputs = await this.loadInputs(db, workspaceId, prId);
    if (!inputs) throw new NotFoundError('Pull request not found');

    const result = await repoIntel.getBlastRadius(inputs.repoId, inputs.changedFiles);
    const indexState = await repoIntel.getIndexState(inputs.repoId);
    const limits = repoIntel.getBlastLimits();
    const out = toBlastRadius(result, {
      changedFiles: inputs.changedFiles,
      indexStatus: indexState.status,
      indexReason: deriveIndexReason(config.repoIntelEnabled, indexState),
      limits: { max_callers_per_symbol: limits.maxCallersPerSymbol, bfs_depth: limits.bfsDepth },
    });

    log.info(
      {
        prId,
        repoId: inputs.repoId,
        indexStatus: indexState.status,
        changedFiles: inputs.changedFiles.length,
        symbols: out.stats?.symbols,
        callers: out.stats?.callers,
        source: result.degraded ? 'fallback' : 'index',
        degraded: out.degraded,
        durationMs: this.now() - started,
      },
      'blast: read repo-intel index',
    );
    return out;
  }

  /**
   * Recent merged PRs that touched at least one of this PR's files. Best-effort:
   * no token / GitHub error -> `{ history: [] }` (not cached) plus a warn log.
   */
  async getHistoryForPr(
    workspaceId: string,
    prId: string,
    log: BlastLogger = noopLog,
  ): Promise<PrHistory> {
    const inputs = await this.loadHistory(this.container.db, workspaceId, prId);
    if (!inputs) throw new NotFoundError('Pull request not found');
    if (inputs.changedFiles.length === 0) return { history: [] };

    const key = `${inputs.repoId}:${inputs.prNumber}:${inputs.headSha}`;
    const hit = this.historyCache.get(key);
    if (hit && this.now() - hit.at < HISTORY_CACHE_TTL_MS) return hit.value;

    const pending = this.historyInFlight.get(key);
    if (pending) return pending;
    const run = this.scanHistory(inputs, key, prId, log).finally(() => this.historyInFlight.delete(key));
    this.historyInFlight.set(key, run);
    return run;
  }

  private async scanHistory(
    inputs: HistoryInputs,
    key: string,
    prId: string,
    log: BlastLogger,
  ): Promise<PrHistory> {
    try {
      const gh = await this.container.github();
      // +1: the current PR may be among the merged ones and is excluded below.
      const merged = await gh.listMergedPullRequests(inputs.repo, HISTORY_SCAN_LIMIT + 1);
      const scan = merged.filter((p) => p.number !== inputs.prNumber).slice(0, HISTORY_SCAN_LIMIT);
      // Bounded fan-out; one failing PR-files call drops that PR, not the whole answer.
      const candidates: HistoryCandidate[] = [];
      for (let i = 0; i < scan.length; i += HISTORY_FETCH_CONCURRENCY) {
        const batch = scan.slice(i, i + HISTORY_FETCH_CONCURRENCY);
        const settled = await Promise.allSettled(
          batch.map(async (pr) => ({ pr, files: await gh.listPullRequestFiles(inputs.repo, pr.number) })),
        );
        for (const r of settled) if (r.status === 'fulfilled') candidates.push(r.value);
      }
      const value: PrHistory = {
        history: buildHistory(inputs.changedFiles, candidates, HISTORY_MAX_ITEMS),
      };
      this.remember(key, value);
      return value;
    } catch (err) {
      log.warn({ prId, err: err instanceof Error ? err.message : String(err) }, 'blast: pr history unavailable');
      return { history: [] };
    }
  }

  private remember(key: string, value: PrHistory): void {
    this.historyCache.delete(key);
    this.historyCache.set(key, { at: this.now(), value });
    while (this.historyCache.size > HISTORY_CACHE_MAX_ENTRIES) {
      const oldest = this.historyCache.keys().next().value;
      if (oldest === undefined) break;
      this.historyCache.delete(oldest);
    }
  }
}
