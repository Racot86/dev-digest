import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { SmartDiff } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { NotFoundError } from '../../platform/errors.js';
import { buildSmartDiff } from './build.js';
import { loadSmartDiffInputs } from './repository.js';

export type SmartDiffLoader = typeof loadSmartDiffInputs;

/**
 * GET /pulls/:id/smart-diff — files of a PR grouped by role
 * (core → tests → wiring → docs → boilerplate) with the line numbers of the
 * latest review's findings. Deterministic: no model call.
 *
 * Factory so tests can inject the loader without a database.
 */
export function createSmartDiffRoutes(deps: { loadInputs?: SmartDiffLoader } = {}): FastifyPluginAsync {
  const loadInputs = deps.loadInputs ?? loadSmartDiffInputs;
  return async function smartDiffRoutes(appBase: FastifyInstance) {
    const app = appBase.withTypeProvider<ZodTypeProvider>();
    const { container } = app;

    app.get(
      '/pulls/:id/smart-diff',
      { schema: { params: IdParams, response: { 200: SmartDiff } } },
      async (req): Promise<SmartDiff> => {
        const { workspaceId } = await getContext(container, req);
        const inputs = await loadInputs(container.db, workspaceId, req.params.id);
        if (!inputs) throw new NotFoundError('Pull request not found');
        return buildSmartDiff(inputs.files, inputs.findings);
      },
    );
  };
}

export default createSmartDiffRoutes();
