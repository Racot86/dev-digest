/**
 * Guarded document read for clone working-tree files.
 *
 * Reading routes through the T3 path-guard before any filesystem operation,
 * so the same AC-30 boundary covers Preview reads and run-time injection reads.
 *
 * There is deliberately NO write path: the clone mirrors the remote, so a
 * resync would overwrite local edits (the UI Edit tab is a disabled stub).
 *
 * IMPORTANT: Do NOT replace these with `git.readFile(repo, path)` — that
 * method is unguarded (bare readFile without traversal/symlink checks).
 */

import fs from 'node:fs/promises';
import type { GitClient, RepoRef } from '../../vendor/shared/adapters.js';
import { assertInsideClone } from './path-guard.js';
import { ValidationError } from '../../platform/errors.js';
import { EXCLUDED_DIR_NAMES } from './constants.js';

const EXCLUDED_DIRS = new Set<string>(EXCLUDED_DIR_NAMES);

/**
 * Read guard: a `.md` file with no dot-segment (`.git`, `.github`, …) and no
 * excluded dir in its path. Deliberately broader than discovery's roots, so a
 * document attached before roots were configured (e.g. a root README) still
 * resolves at review time instead of silently going missing.
 * Without this, `.git/config` and other tooling files in the clone would be
 * readable through the API.
 */
export function assertDocumentPath(relPath: string): void {
  const segments = relPath.split(/[\\/]+/).filter((s) => s.length > 0);
  const bad =
    !relPath.toLowerCase().endsWith('.md') ||
    segments.some((s) => s.startsWith('.') || EXCLUDED_DIRS.has(s));
  if (bad) {
    throw new ValidationError(`Not a project document path: "${relPath}"`);
  }
}

/**
 * Read a text file from the clone working tree.
 *
 * Resolves `cloneRoot` via `git.clonePathFor(repoRef)`, validates the path
 * through `assertInsideClone` (blocks traversal and symlink-escape), then
 * reads the file as UTF-8.
 *
 * @throws {ValidationError}   if `filePath` is absolute, contains `..`, or
 *                             resolves outside the clone root (symlink escape).
 * @throws {Error}             if the file does not exist (ENOENT) or is not
 *                             readable — callers should catch and record the
 *                             skip (AC-22 fail-soft requirement).
 */
export async function readDocument(
  git: GitClient,
  repoRef: RepoRef,
  filePath: string,
): Promise<string> {
  assertDocumentPath(filePath);
  const cloneRoot = git.clonePathFor(repoRef);

  // assertInsideClone requires the file to already exist (it realpaths the
  // target). A missing file will throw with an ENOENT-based ValidationError so
  // callers can distinguish "guard violation" (400) from "file missing" (skip).
  const validatedPath = await assertInsideClone(cloneRoot, filePath);

  return fs.readFile(validatedPath, 'utf8');
}
