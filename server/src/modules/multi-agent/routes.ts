import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AgentRunEstimate, MultiAgentRun, MultiAgentRunListItem } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { MultiAgentService } from './service.js';

/**
 * GET /repos/:id/multi-agent-runs  — groups of a repo, newest first (max 10)
 * GET /multi-agent-runs/:id        — one group: columns + similar-finding groups
 * GET /multi-agent/estimates       — per-agent avg duration/cost over last <=10 done runs
 *
 * Estimates live off `/agents/*` to avoid the `/agents/:id` uuid param route.
 */
const multiAgentRoutes: FastifyPluginAsync = async (appBase: FastifyInstance) => {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new MultiAgentService(container);

  app.get(
    '/repos/:id/multi-agent-runs',
    { schema: { params: IdParams, response: { 200: z.array(MultiAgentRunListItem) } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.list(workspaceId, req.params.id);
    },
  );

  app.get(
    '/multi-agent-runs/:id',
    { schema: { params: IdParams, response: { 200: MultiAgentRun } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.detail(workspaceId, req.params.id);
    },
  );

  app.get(
    '/multi-agent/estimates',
    { schema: { response: { 200: z.array(AgentRunEstimate) } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.estimates(workspaceId);
    },
  );
};

export default multiAgentRoutes;
