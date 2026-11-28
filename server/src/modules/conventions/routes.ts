import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { ConventionStatus } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { ConventionsService } from './service.js';
import { MAX_RULE_CHARS, MAX_SKILL_BODY_CHARS } from './constants.js';

const UpdateBody = z
  .object({
    status: ConventionStatus.optional(),
    rule: z
      .string()
      .trim()
      .min(1)
      .max(MAX_RULE_CHARS)
      .transform((r) => r.replace(/\s+/g, ' '))
      .optional(),
  })
  .refine((b) => b.status !== undefined || b.rule !== undefined, {
    message: 'Nothing to update',
  });

const DraftBody = z.object({ convention_ids: z.array(z.string().uuid()).min(1).optional() });

const CreateSkillBody = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(1024),
  body: z.string().min(1).max(MAX_SKILL_BODY_CHARS),
  convention_ids: z.array(z.string().uuid()).min(1),
});

/**
 * Conventions Extractor.
 *   GET   /repos/:id/conventions              → candidates of a repo
 *   POST  /repos/:id/conventions/extract      → run the analysis (one model call)
 *   PATCH /conventions/:id                    → { status?, rule? } accept / reject / edit
 *   POST  /repos/:id/conventions/skill-draft  → { convention_ids? } → editable draft
 *   POST  /repos/:id/conventions/skill        → save the draft as a Skill (201)
 */
export default async function conventionsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new ConventionsService(app.container);

  app.get('/repos/:id/conventions', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.list(workspaceId, req.params.id);
  });

  app.post('/repos/:id/conventions/extract', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.extract(workspaceId, req.params.id);
  });

  app.patch(
    '/conventions/:id',
    { schema: { params: IdParams, body: UpdateBody } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.update(workspaceId, req.params.id, req.body);
    },
  );

  app.post(
    '/repos/:id/conventions/skill-draft',
    { schema: { params: IdParams, body: DraftBody } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.skillDraft(workspaceId, req.params.id, req.body.convention_ids);
    },
  );

  app.post(
    '/repos/:id/conventions/skill',
    { schema: { params: IdParams, body: CreateSkillBody } },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const skill = await service.createSkill(workspaceId, req.params.id, req.body);
      reply.status(201);
      return skill;
    },
  );
}
