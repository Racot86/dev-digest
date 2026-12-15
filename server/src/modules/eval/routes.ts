import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  EvalAgentSummary,
  EvalCase,
  EvalCaseCreate,
  EvalCaseDraft,
  EvalCaseTrial,
  EvalCasePatch,
  EvalCompare,
  EvalDashboard,
  EvalRun,
  EvalRunDetail,
  EvalRunPage,
} from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { AppError } from '../../platform/errors.js';
import { RUN_CURSOR_RE, RUN_START_LIMIT_PER_MIN, TRY_LIMIT_PER_MIN } from './constants.js';
import { EvalService, type EvalServiceOverrides } from './service.js';

/**
 * Eval routes. Every handler resolves the workspace from the auth port (never from the client)
 * and delegates to `EvalService`. Static paths are registered BEFORE their `/:id` siblings
 * (`/eval-runs/compare` before `/eval-runs/:id`).
 */

const CompareQuery = z.object({ a: z.string().uuid(), b: z.string().uuid() });
const RunsQuery = z.object({ cursor: z.string().max(200).optional() });

/** Factory so tests can inject the review function / logger. */
export function createEvalRoutes(deps: Pick<EvalServiceOverrides, 'reviewFn' | 'repo'> = {}): FastifyPluginAsync {
  return async function evalRoutes(appBase: FastifyInstance) {
    const app = appBase.withTypeProvider<ZodTypeProvider>();
    const { container } = app;
    const service = new EvalService(container, { ...deps, log: app.log });
    const ws = async (req: Parameters<typeof getContext>[1]) => (await getContext(container, req)).workspaceId;

    // AC-68: a run left queued/running by a previous process can never finish.
    // Best-effort: an unreachable database must not stop the server from booting.
    app.addHook('onReady', async () => {
      try {
        const n = await service.sweepInterrupted();
        if (n > 0) app.log.warn({ interrupted: n }, 'eval: marked interrupted runs failed');
      } catch (e) {
        app.log.warn({ err: e instanceof Error ? e.message : String(e) }, 'eval: interrupted-run sweep skipped');
      }
    });

    // ---- cases ----
    app.get(
      '/findings/:id/eval-case-preview',
      { schema: { params: IdParams, response: { 200: EvalCaseDraft } } },
      async (req) => service.preview(await ws(req), req.params.id),
    );

    app.get(
      '/agents/:id/eval-cases',
      { schema: { params: IdParams, response: { 200: z.array(EvalCase) } } },
      async (req) => service.listCases(await ws(req), req.params.id),
    );

    app.post(
      '/agents/:id/eval-cases',
      { schema: { params: IdParams, body: EvalCaseCreate, response: { 201: EvalCase } } },
      async (req, reply) => {
        const created = await service.createCase(await ws(req), req.params.id, req.body);
        return reply.status(201).send(created);
      },
    );

    // Dry-run trials: nothing is persisted. Static `/eval-cases/try` has no `/:id` sibling clash
    // (`/agents/:id/eval-cases/try` is a distinct path from `/agents/:id/eval-cases`).
    const tryLimit = {
      rateLimit: {
        max: TRY_LIMIT_PER_MIN,
        timeWindow: '1 minute',
        keyGenerator: async (req: Parameters<typeof getContext>[1]) => `eval-try:${await ws(req)}`,
      },
    };

    app.post(
      '/agents/:id/eval-cases/try',
      { schema: { params: IdParams, body: EvalCaseCreate, response: { 200: EvalCaseTrial } }, config: tryLimit },
      async (req) => service.tryDraft(await ws(req), req.params.id, req.body),
    );

    app.post(
      '/eval-cases/:id/try',
      { schema: { params: IdParams, response: { 200: EvalCaseTrial } }, config: tryLimit },
      async (req) => service.trySaved(await ws(req), req.params.id),
    );

    app.get(
      '/eval-cases/:id',
      { schema: { params: IdParams, response: { 200: EvalCase } } },
      async (req) => service.getCase(await ws(req), req.params.id),
    );

    app.patch(
      '/eval-cases/:id',
      { schema: { params: IdParams, body: EvalCasePatch, response: { 200: EvalCase } } },
      async (req) => service.updateCase(await ws(req), req.params.id, req.body),
    );

    app.delete('/eval-cases/:id', { schema: { params: IdParams } }, async (req, reply) => {
      await service.deleteCase(await ws(req), req.params.id);
      return reply.status(204).send();
    });

    // ---- runs ----
    app.post(
      '/agents/:id/eval-runs',
      {
        schema: { params: IdParams, response: { 202: EvalRun } },
        // 5 starts per minute per workspace (AC-66). No-op under NODE_ENV=test (global limiter off).
        config: {
          rateLimit: {
            max: RUN_START_LIMIT_PER_MIN,
            timeWindow: '1 minute',
            keyGenerator: async (req: Parameters<typeof getContext>[1]) => `eval-start:${await ws(req)}`,
          },
        },
      },
      async (req, reply) => {
        const run = await service.startRun(await ws(req), req.params.id, req.log);
        return reply.status(202).send(run);
      },
    );

    app.get(
      '/agents/:id/eval-runs',
      { schema: { params: IdParams, querystring: RunsQuery, response: { 200: EvalRunPage } } },
      async (req) => {
        const { cursor } = req.query;
        // A malformed cursor is a client error (422), never a database error (500).
        if (cursor !== undefined && !RUN_CURSOR_RE.test(cursor)) throw new AppError('invalid_cursor', 'Invalid cursor', 422);
        return service.listRuns(await ws(req), req.params.id, cursor);
      },
    );

    app.get(
      '/agents/:id/eval-summary',
      { schema: { params: IdParams, response: { 200: EvalAgentSummary } } },
      async (req) => service.agentSummary(await ws(req), req.params.id),
    );

    // Static before `/eval-runs/:id`, otherwise `compare` would be matched as an id.
    app.get(
      '/eval-runs/compare',
      { schema: { querystring: CompareQuery, response: { 200: EvalCompare } } },
      async (req) => service.compare(await ws(req), req.query.a, req.query.b),
    );

    app.get(
      '/eval-runs/:id/status',
      { schema: { params: IdParams, response: { 200: EvalRun } } },
      async (req) => service.getRunStatus(await ws(req), req.params.id),
    );

    app.get(
      '/eval-runs/:id',
      { schema: { params: IdParams, response: { 200: EvalRunDetail } } },
      async (req) => service.getRunDetail(await ws(req), req.params.id),
    );

    app.get(
      '/eval/dashboard',
      { schema: { response: { 200: EvalDashboard } } },
      async (req): Promise<EvalDashboard> => service.dashboard(await ws(req)),
    );
  };
}

export default createEvalRoutes();
