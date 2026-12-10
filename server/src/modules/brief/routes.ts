import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { PrBriefResponse } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { GENERATE_RATE_LIMIT } from './constants.js';
import { BriefService, type BriefServiceDeps } from './service.js';

/**
 * GET  /pulls/:id/brief           — cached brief + stale flag. Never calls a model.
 * POST /pulls/:id/brief/generate  — one model call, grounded, cached. Rate-limited.
 * Factory so tests can inject facts / model resolution / clock.
 */
export function createBriefRoutes(deps: BriefServiceDeps = {}): FastifyPluginAsync {
  return async function briefRoutes(appBase: FastifyInstance) {
    const app = appBase.withTypeProvider<ZodTypeProvider>();
    const { container } = app;
    const service = new BriefService(container, deps);

    app.get(
      '/pulls/:id/brief',
      { schema: { params: IdParams, response: { 200: PrBriefResponse } } },
      async (req): Promise<PrBriefResponse> => {
        const { workspaceId } = await getContext(container, req);
        return service.read(workspaceId, req.params.id, req.log);
      },
    );

    app.post(
      '/pulls/:id/brief/generate',
      {
        schema: { params: IdParams, response: { 200: PrBriefResponse } },
        config: { rateLimit: GENERATE_RATE_LIMIT },
      },
      async (req): Promise<PrBriefResponse> => {
        const { workspaceId } = await getContext(container, req);
        return service.generate(workspaceId, req.params.id, req.log);
      },
    );
  };
}

export default createBriefRoutes();
