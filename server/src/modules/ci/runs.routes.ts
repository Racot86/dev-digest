import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { CiRefreshInput, CiRefreshResult, CiRun, CiRunsQuery } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IngestService } from './ingest.service.js';

/** CI Runs routes: list + pull-based refresh. No route accepts an artifact body. */
const runsRoutes: FastifyPluginAsync = async (appBase: FastifyInstance) => {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new IngestService(container);
  const ws = async (req: Parameters<typeof getContext>[1]) => (await getContext(container, req)).workspaceId;

  app.get(
    '/ci-runs',
    { schema: { querystring: CiRunsQuery, response: { 200: z.array(CiRun) } } },
    async (req) => service.listRuns(await ws(req), req.query),
  );

  app.post(
    '/ci-runs/refresh',
    { schema: { body: CiRefreshInput, response: { 200: CiRefreshResult } } },
    async (req) => service.refresh(await ws(req), req.body.agent_id),
  );
};

export default runsRoutes;
