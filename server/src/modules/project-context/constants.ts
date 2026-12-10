/**
 * Project-context discovery configuration.
 *
 * Discovery indexes only the `.md` files that look like project context:
 *   - a file with a directory segment in the configured roots
 *     (`DEFAULT_CONTEXT_ROOTS`, at ANY depth — `specs/a.md`, `client/specs/a.md`,
 *     `server/docs/x/y.md`), or
 *   - a file named `INSIGHTS.md`, anywhere.
 * Everything else (root README, `src/foo.md`, …) is left out.
 *
 * Roots are overridable via the comma-separated env `PROJECT_CONTEXT_ROOTS`
 * (read through `AppConfig.projectContextRoots`, parsed by `parseContextRoots`).
 *
 * The walk prunes every dot-directory and the names in `EXCLUDED_DIR_NAMES`.
 */

// Re-export the canonical type from the shared contract so callers only need
// one import path. `BucketName` is a free-form string (the top-level folder).
export type { BucketName } from '@devdigest/shared';

/** Default directory names whose markdown is indexed (at any depth). */
export const DEFAULT_CONTEXT_ROOTS: readonly string[] = ['specs', 'docs', 'insights'];

/** File name indexed wherever it sits, regardless of roots. */
export const INSIGHTS_FILE_NAME = 'INSIGHTS.md';

/**
 * Parse a comma-separated roots string (trimmed, empty entries ignored).
 * Unset / blank / only-empty-entries → `DEFAULT_CONTEXT_ROOTS`.
 */
export function parseContextRoots(raw: string | undefined | null): string[] {
  const parsed = (raw ?? '')
    .split(',')
    .map((r) => r.trim())
    .filter((r) => r.length > 0);
  return parsed.length > 0 ? parsed : [...DEFAULT_CONTEXT_ROOTS];
}

/**
 * Non-dot directory names pruned anywhere in the tree. Dot-directories are
 * excluded by a separate rule (name starting with "."), so they are not
 * listed here.
 */
export const EXCLUDED_DIR_NAMES = ['node_modules', 'dist', 'build', 'coverage'] as const;

/** Bucket badge for `.md` files that sit at the repo root (no folder). */
export const ROOT_BUCKET = 'root';
