import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { BlastRadius, PrHistory } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { BlastService, type BlastServiceDeps } from './service.js';

export type { BlastLoader } from './repository.js';

/**
 * GET /pulls/:id/blast   — what a PR's changed symbols can reach (callers,
 *                          endpoints, crons), from the READY repo-intel index.
 * GET /pulls/:id/history — recent merged PRs touching the same files (GitHub).
 *
 * Routes only validate, call `BlastService` and reply. Factory so tests can
 * inject loaders / clock without a database.
 */
export function createBlastRoutes(deps: BlastServiceDeps = {}): FastifyPluginAsync {
  return async function blastRoutes(appBase: FastifyInstance) {
    const app = appBase.withTypeProvider<ZodTypeProvider>();
    const { container } = app;
    const service = new BlastService(container, deps);

    app.get(
      '/pulls/:id/blast',
      { schema: { params: IdParams, response: { 200: BlastRadius } } },
      async (req): Promise<BlastRadius> => {
        const { workspaceId } = await getContext(container, req);
        return service.getForPr(workspaceId, req.params.id, req.log);
      },
    );

    app.get(
      '/pulls/:id/history',
      { schema: { params: IdParams, response: { 200: PrHistory } } },
      async (req): Promise<PrHistory> => {
        const { workspaceId } = await getContext(container, req);
        return service.getHistoryForPr(workspaceId, req.params.id, req.log);
      },
    );
  };
}

export default createBlastRoutes();
