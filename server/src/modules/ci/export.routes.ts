import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { CiExportInput } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { ExportService } from './export.service.js';

/**
 * Export-to-CI routes (workspace-scoped):
 *   POST /agents/:id/export-ci/preview  → CiPreview
 *   POST /agents/:id/export-ci          → CiExport (opens/reuses the PR)
 *   POST /agents/:id/export-ci/zip      → application/zip
 *   GET  /agents/:id/ci-installations   → CiInstallation[]
 * Bodies are `.strict()` — extra keys / other paths are a 422 (AC-59). Request
 * bodies and file contents are never logged.
 */
export default async function exportRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new ExportService(app.container);

  app.post(
    '/agents/:id/export-ci/preview',
    { schema: { params: IdParams, body: CiExportInput } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.preview(workspaceId, req.params.id, req.body);
    },
  );

  app.post(
    '/agents/:id/export-ci/zip',
    { schema: { params: IdParams, body: CiExportInput } },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const { bytes, filename } = await service.exportZip(workspaceId, req.params.id, req.body);
      return reply
        .type('application/zip')
        .header('Content-Disposition', `attachment; filename="${filename}"`)
        .send(Buffer.from(bytes));
    },
  );

  app.post(
    '/agents/:id/export-ci',
    { schema: { params: IdParams, body: CiExportInput } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.exportPr(workspaceId, req.params.id, req.body);
    },
  );

  app.get('/agents/:id/ci-installations', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.listInstallations(workspaceId, req.params.id);
  });
}
