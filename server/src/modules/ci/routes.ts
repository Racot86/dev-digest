import type { FastifyPluginAsync } from 'fastify';
import exportRoutes from './export.routes.js';
import runsRoutes from './runs.routes.js';

/** Composite plugin for the `ci` module: export + CI-runs routes live in their own files. */
const ciRoutes: FastifyPluginAsync = async (app) => {
  await app.register(exportRoutes);
  await app.register(runsRoutes);
};

export default ciRoutes;
