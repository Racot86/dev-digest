import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { BlastRadius } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { NotFoundError } from '../../platform/errors.js';
import { BFS_DEPTH, MAX_CALLERS_PER_SYMBOL } from '../repo-intel/index.js';
import { toBlastRadius } from './map.js';
import { loadBlastInputs } from './repository.js';

export type BlastLoader = typeof loadBlastInputs;

/**
 * GET /pulls/:id/blast — what a PR's changed symbols can reach: callers
 * (file:line), endpoints and cron jobs. Reads the READY repo-intel index through
 * one `getBlastRadius` call (+ one index-state row read); no parsing, no model call.
 *
 * Factory so tests can inject the loader without a database.
 */
export function createBlastRoutes(deps: { loadInputs?: BlastLoader } = {}): FastifyPluginAsync {
  const loadInputs = deps.loadInputs ?? loadBlastInputs;
  return async function blastRoutes(appBase: FastifyInstance) {
    const app = appBase.withTypeProvider<ZodTypeProvider>();
    const { container } = app;

    app.get(
      '/pulls/:id/blast',
      { schema: { params: IdParams, response: { 200: BlastRadius } } },
      async (req): Promise<BlastRadius> => {
        const started = Date.now();
        const { workspaceId } = await getContext(container, req);
        const inputs = await loadInputs(container.db, workspaceId, req.params.id);
        if (!inputs) throw new NotFoundError('Pull request not found');

        const result = await container.repoIntel.getBlastRadius(inputs.repoId, inputs.changedFiles);
        const indexState = await container.repoIntel.getIndexState(inputs.repoId);
        const out = toBlastRadius(result, {
          changedFiles: inputs.changedFiles,
          indexStatus: indexState.status,
          limits: { max_callers_per_symbol: MAX_CALLERS_PER_SYMBOL, bfs_depth: BFS_DEPTH },
        });

        req.log.info(
          {
            prId: req.params.id,
            repoId: inputs.repoId,
            indexStatus: indexState.status,
            changedFiles: inputs.changedFiles.length,
            symbols: out.stats?.symbols,
            callers: out.stats?.callers,
            source: result.degraded ? 'fallback' : 'index',
            degraded: out.degraded,
            durationMs: Date.now() - started,
          },
          'blast: read repo-intel index',
        );
        return out;
      },
    );
  };
}

export default createBlastRoutes();
