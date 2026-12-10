import { z } from 'zod';

/**
 * Project Context contracts — discovery, document content, and attach/save bodies.
 *
 * Used by the project-context module (server), the agent/skill Context tabs (client),
 * and the run-executor (server) to pass `specs` into reviewPullRequest.
 */

// ---- Bucket (top-level folder badge) ----
// A document's "bucket" is the top-level folder of its repo-relative path
// (e.g. "docs", "server", "client") — or "root" for files at the repo root.
// Free-form because discovery surfaces every `.md` file in the clone, not a
// fixed set of folders.
export const BucketName = z.string();
export type BucketName = z.infer<typeof BucketName>;

// ---- Document kind (what the document is, independent of where it sits) ----

/**
 * Discovery indexes only the configured context roots (`specs/`, `docs/`,
 * `insights/` at any depth, plus `INSIGHTS.md` files), so every document has a
 * kind. `other` covers a path attached earlier that matches no root (e.g. a
 * root README) — it is still injected, listed last.
 */
export const DocumentKind = z.enum(['spec', 'doc', 'insight', 'other']);
export type DocumentKind = z.infer<typeof DocumentKind>;

/** Order in which kinds are grouped in the UI preview and in the prompt. */
export const DOCUMENT_KIND_ORDER: readonly DocumentKind[] = ['spec', 'doc', 'insight', 'other'];

/** Soft budget for the injected `## Project context` section, in estimated tokens (chars / 4). */
export const PROJECT_CONTEXT_TOKEN_BUDGET = 8000;

/** Classify a repo-relative POSIX path. Pure; shared by server injection and client preview. */
export function documentKind(path: string): DocumentKind {
  const segments = path.split('/');
  const file = segments[segments.length - 1] ?? '';
  const dirs = segments.slice(0, -1);
  if (file === 'INSIGHTS.md' || dirs.includes('insights')) return 'insight';
  if (dirs.includes('specs')) return 'spec';
  if (dirs.includes('docs')) return 'doc';
  return 'other';
}

/** Stable-group paths by kind in DOCUMENT_KIND_ORDER, keeping the given order inside a kind. */
export function groupPathsByKind(paths: readonly string[]): { kind: DocumentKind; paths: string[] }[] {
  return DOCUMENT_KIND_ORDER.map((kind) => ({ kind, paths: paths.filter((p) => documentKind(p) === kind) })).filter(
    (g) => g.paths.length > 0,
  );
}

// ---- Discovery ----

/** A single discovered markdown document, badged by its top-level folder. */
export const DiscoveredDocument = z.object({
  path: z.string(),
  bucket: BucketName,
  kind: DocumentKind,
  estimated_tokens: z.number().int(),
  /** How many agents currently have this path in their attached_doc_paths. */
  used_by_agents: z.number().int().optional(),
});
export type DiscoveredDocument = z.infer<typeof DiscoveredDocument>;

/** Summary footer returned alongside the document list. */
export const DiscoverySummary = z.object({
  document_count: z.number().int(),
  total_estimated_tokens: z.number().int(),
  /** ISO 8601 timestamp of when discovery ran. */
  refreshed_at: z.string(),
  clone_available: z.boolean(),
});
export type DiscoverySummary = z.infer<typeof DiscoverySummary>;

// ---- Document content ----

/** Path + raw text of a single document (Preview/Edit payload). */
export const DocumentContent = z.object({
  path: z.string(),
  text: z.string(),
});
export type DocumentContent = z.infer<typeof DocumentContent>;

// ---- Request bodies ----

/** Body for PUT /agents/:id/attached-docs and PUT /skills/:id/attached-docs.
 *  `paths` is ordered — array index IS the attach order. */
export const SetAttachedDocsBody = z.object({
  paths: z.array(z.string()),
});
export type SetAttachedDocsBody = z.infer<typeof SetAttachedDocsBody>;

// Editing documents in place was removed: the clone is a mirror of the remote,
// so a resync would overwrite local edits. The Edit tab is a disabled stub.
