import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { AgentPerformanceReport, AgentStatsReport, PeriodQuery } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { PerformanceRepository } from './repository.js';
import { PerformanceService } from './service.js';

/**
 *   GET /agent-performance   → all agents over a period
 *   GET /agents/:id/stats    → one agent over a period
 * Query: `period=1d|30d|custom` (default 30d), `from`/`to` (UTC days, custom only).
 */
const agentPerformanceRoutes: FastifyPluginAsync = async (appBase: FastifyInstance) => {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new PerformanceService(new PerformanceRepository(container.db));

  app.get(
    '/agent-performance',
    { schema: { querystring: PeriodQuery, response: { 200: AgentPerformanceReport } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.report(workspaceId, req.query);
    },
  );

  app.get(
    '/agents/:id/stats',
    { schema: { params: IdParams, querystring: PeriodQuery, response: { 200: AgentStatsReport } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.agentStats(workspaceId, req.params.id, req.query);
    },
  );
};

export default agentPerformanceRoutes;
