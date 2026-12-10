import type { Container } from '../../platform/container.js';
import { RepoRepository } from '../repos/repository.js';
import { NotFoundError } from '../../platform/errors.js';
import type { DocumentContent } from '@devdigest/shared';
import { readDocument } from './documents.js';
import { ContextService, type ProjectContextList } from './context.service.js';

export type { ProjectContextList };

/**
 * T7 — project-context service. Reads documents; listing and reindexing are
 * delegated to `ContextService` (the owner of the document index and its
 * cache). No HTTP, no raw SQL. There is intentionally no save: the clone
 * mirrors the remote, so a resync would overwrite local edits.
 */
export class ProjectContextService {
  private repoRepo: RepoRepository;
  private context: ContextService;

  constructor(private container: Container, context?: ContextService) {
    this.repoRepo = new RepoRepository(container.db);
    this.context = context ?? new ContextService(container);
  }

  /** Cached document index (see ContextService.list). */
  listForRepo(workspaceId: string, repoId: string): Promise<ProjectContextList> {
    return this.context.list(workspaceId, repoId);
  }

  /** Rebuild the index from the clone (see ContextService.reindex). */
  reindexForRepo(workspaceId: string, repoId: string): Promise<ProjectContextList> {
    return this.context.reindex(workspaceId, repoId);
  }

  /**
   * Read a single document from the clone working tree.
   *
   * @throws {ValidationError} if the path is absolute, contains `..`, or
   *   resolves outside the clone root.
   * @throws {NotFoundError}   if the repo is not found.
   * @throws {Error}           if the file does not exist or is unreadable
   *   (callers map this to 404).
   */
  async readDocument(workspaceId: string, repoId: string, filePath: string): Promise<DocumentContent> {
    const repo = await this.repoRepo.getById(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repo not found');

    const repoRef = { owner: repo.owner, name: repo.name };
    const text = await readDocument(this.container.git, repoRef, filePath);
    return { path: filePath, text };
  }
}
