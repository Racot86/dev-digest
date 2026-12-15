import type { FindingActionKind } from '@devdigest/shared';
import { AppError, NotFoundError } from '../../platform/errors.js';
import type { ReviewRepository } from './repository.js';
import { findingRowToDto, type ReviewDtoFinding } from './helpers.js';

/**
 * Finding actions: accept / dismiss / learn (writes one `memory` row). These decisions
 * are the dataset later milestones build on (eval cases from accept/dismiss, the
 * `learn → memory` action, etc.).
 */
export async function actOnFinding(
  repo: ReviewRepository,
  workspaceId: string,
  findingId: string,
  action: FindingActionKind,
): Promise<{ finding: ReviewDtoFinding; memoryId?: string }> {
  const ctx = await repo.findingContext(findingId);
  if (!ctx || ctx.pull.workspaceId !== workspaceId) {
    throw new NotFoundError('Finding not found');
  }

  switch (action) {
    case 'accept': {
      const row = await repo.setFindingAccepted(findingId, new Date());
      return { finding: findingRowToDto(row!) };
    }
    case 'dismiss': {
      const row = await repo.setFindingDismissed(findingId, new Date());
      return { finding: findingRowToDto(row!) };
    }
    case 'learn': {
      // Idempotent: a repeated Learn returns the existing memory row.
      const existing = await repo.findLearningForFinding(workspaceId, findingId);
      if (existing) return { finding: findingRowToDto(ctx.finding), memoryId: existing.id };
      const f = ctx.finding;
      const mem = await repo.insertLearning({
        workspaceId: ctx.pull.workspaceId,
        repoId: ctx.pull.repoId,
        content: `${f.title}\n\n${f.rationale}`.trim().slice(0, 2000),
        confidence: f.confidence,
        sources: {
          finding_id: f.id,
          agent_run_id: ctx.review.runId ?? null,
          file: f.file,
          start_line: f.startLine,
        },
      });
      return { finding: findingRowToDto(f), memoryId: mem.id };
    }
    default:
      throw new AppError('invalid_action', `Action '${action}' is not available in the starter`, 400);
  }
}
