import fs from 'node:fs/promises';
import type { Container } from '../../platform/container.js';
import { RepoRepository } from '../repos/repository.js';
import { NotFoundError } from '../../platform/errors.js';
import type { DiscoveredDocument, DiscoverySummary } from '@devdigest/shared';
import { discover as discoverDocuments, type DiscoveryResult } from './discovery.js';
import { parseContextRoots } from './constants.js';

export interface ProjectContextList {
  documents: DiscoveredDocument[];
  summary: DiscoverySummary;
}

/** Test seams — production wiring uses the defaults. */
export interface ContextServiceDeps {
  repoRepo?: Pick<RepoRepository, 'getById'>;
  discover?: typeof discoverDocuments;
}

/**
 * Owns the project-context document INDEX of a repo: clone-availability check,
 * discovery over the configured roots, `used_by_agents` enrichment, and an
 * in-memory cache so repeated listings do not re-walk the clone.
 *
 * Cache: keyed by `${workspaceId}:${repoId}`. The repo is ALWAYS resolved via
 * `getById(workspaceId, repoId)` before the cache is consulted, so a workspace
 * can never read (or trigger) another workspace's entry. Only the discovery
 * result is cached; `used_by_agents` is recomputed on every call so attaching
 * a doc to an agent shows up without a reindex. `reindex()` is the explicit
 * "rescan the clone" action.
 */
export class ContextService {
  private repoRepo: Pick<RepoRepository, 'getById'>;
  private discoverFn: typeof discoverDocuments;
  private cache = new Map<string, Promise<DiscoveryResult>>();
  private cachedPath = new Map<string, string>();

  constructor(
    private container: Container,
    deps: ContextServiceDeps = {},
  ) {
    this.repoRepo = deps.repoRepo ?? new RepoRepository(container.db);
    this.discoverFn = deps.discover ?? discoverDocuments;
  }

  /** Cached index for the repo, building it on first use. */
  async list(workspaceId: string, repoId: string): Promise<ProjectContextList> {
    const clonePath = await this.resolveClonePath(workspaceId, repoId);
    // "No clone" is never cached: the clone usually appears moments later
    // (first sync), and a cached empty index would hide it until a manual reindex.
    if (clonePath === null) return this.enrich(workspaceId, await this.build(null));
    const key = cacheKey(workspaceId, repoId);
    let entry = this.cache.get(key);
    // A moved/re-cloned repo gets a new clone path → rebuild instead of serving the old index.
    if (entry && this.cachedPath.get(key) !== clonePath) {
      this.cache.delete(key);
      entry = undefined;
    }
    if (!entry) {
      this.cachedPath.set(key, clonePath);
      entry = this.build(clonePath);
      this.cache.set(key, entry);
      // Never cache a failed build.
      entry.catch(() => {
        if (this.cache.get(key) === entry) this.cache.delete(key);
      });
    }
    return this.enrich(workspaceId, await entry);
  }

  /** Drop the cached entry and rebuild it; returns the fresh list. */
  async reindex(workspaceId: string, repoId: string): Promise<ProjectContextList> {
    // Resolve (and tenancy-check) first so a foreign repo id cannot touch the cache.
    await this.resolveClonePath(workspaceId, repoId);
    this.cache.delete(cacheKey(workspaceId, repoId));
    this.cachedPath.delete(cacheKey(workspaceId, repoId));
    return this.list(workspaceId, repoId);
  }

  private async resolveClonePath(workspaceId: string, repoId: string): Promise<string | null> {
    const repo = await this.repoRepo.getById(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repo not found');
    // Prefer fs.stat over the nullable clone_path column: a stale path whose
    // directory was deleted counts as "no clone" (clone_available: false).
    if (!repo.clonePath) return null;
    try {
      await fs.stat(repo.clonePath);
      return repo.clonePath;
    } catch {
      return null;
    }
  }

  private build(cloneRoot: string | null): Promise<DiscoveryResult> {
    const roots = parseContextRoots(this.container.config.projectContextRoots);
    return this.discoverFn(cloneRoot, this.container.tokenizer, roots);
  }

  /** Attach the count of workspace agents referencing each document. */
  private async enrich(workspaceId: string, result: DiscoveryResult): Promise<ProjectContextList> {
    const agents = await this.container.agentsRepo.list(workspaceId);
    const documents = result.documents.map((doc) => ({
      ...doc,
      used_by_agents: agents.filter((a) => (a.attachedDocPaths as string[]).includes(doc.path)).length,
    }));
    return { documents, summary: result.summary };
  }
}

function cacheKey(workspaceId: string, repoId: string): string {
  return `${workspaceId}:${repoId}`;
}
