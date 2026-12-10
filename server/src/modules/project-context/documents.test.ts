/**
 * Unit tests for documents.ts (AC-32/AC-33)
 *
 * readDocument delegates to the path-guard, so traversal
 * rejection is tested here. We use a real temp dir so
 * path-guard's realpath calls work correctly.
 *
 * Contracts:
 *  - guarded read returns file text (AC-32)
 *  - traversal path is refused for read (AC-30 delegation)
 */

import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { readDocument } from './documents.js';
import { ValidationError } from '../../platform/errors.js';
import type { GitClient, RepoRef } from '../../vendor/shared/adapters.js';

// ---------------------------------------------------------------------------
// Temp-dir lifecycle
// ---------------------------------------------------------------------------

const tmpDirs: string[] = [];

async function makeTmpDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'docs-test-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(async () => {
  for (const d of tmpDirs.splice(0)) {
    await fs.rm(d, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const REPO_REF: RepoRef = { owner: 'test-owner', name: 'test-repo' };

/**
 * Build a minimal GitClient stub whose clonePathFor returns the given root.
 * We track method calls to assert that write makes NO git operation.
 */
function makeGit(cloneRoot: string): GitClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    clonePathFor: (_repo: RepoRef) => cloneRoot,
    clone: async (...args: unknown[]) => { calls.push('clone'); return { path: cloneRoot }; },
    fetchPullHead: async (...args: unknown[]) => { calls.push('fetchPullHead'); },
    sync: async (...args: unknown[]) => { calls.push('sync'); return { head: 'abc' }; },
    currentHead: async () => { calls.push('currentHead'); return 'abc'; },
    diffNameOnly: async () => { calls.push('diffNameOnly'); return []; },
    diff: async () => { calls.push('diff'); return { raw: '', files: [] }; },
    blame: async () => { calls.push('blame'); return []; },
    log: async () => { calls.push('log'); return []; },
    readFile: async (_repo: RepoRef, p: string) => { calls.push(`readFile:${p}`); return ''; },
  } as unknown as GitClient & { calls: string[] };
}

// ---------------------------------------------------------------------------
// readDocument
// ---------------------------------------------------------------------------

describe('readDocument', () => {
  it('returns the file text for an existing in-tree path (AC-32)', async () => {
    const root = await makeTmpDir();
    const docsDir = path.join(root, 'docs');
    await fs.mkdir(docsDir);
    await fs.writeFile(path.join(docsDir, 'guide.md'), '# Guide\nHello world');

    const git = makeGit(root);
    const text = await readDocument(git, REPO_REF, 'docs/guide.md');

    // guarded read returns the file contents
    expect(text).toBe('# Guide\nHello world');
  });

  it('rejects traversal path (../../etc/passwd) with ValidationError', async () => {
    const root = await makeTmpDir();
    const git = makeGit(root);

    // traversal must be refused
    await expect(
      readDocument(git, REPO_REF, '../../etc/passwd'),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('rejects absolute path (/etc/passwd) with ValidationError', async () => {
    const root = await makeTmpDir();
    const git = makeGit(root);

    await expect(
      readDocument(git, REPO_REF, '/etc/passwd'),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('throws when the file does not exist', async () => {
    const root = await makeTmpDir();
    const git = makeGit(root);

    // file does not exist → should throw (ValidationError from safeRealpath ENOENT)
    await expect(
      readDocument(git, REPO_REF, 'docs/nonexistent.md'),
    ).rejects.toThrow();
  });
});

describe('document path allow-list', () => {
  it.each(['.git/config', '.git/hooks/pre-commit.md', 'docs/.hidden/x.md', 'node_modules/a/README.md', 'src/index.ts', 'README'])(
    'refuses %s for read',
    async (p) => {
      const root = await makeTmpDir();
      const git = makeGit(root);
      await expect(readDocument(git, REPO_REF, p)).rejects.toBeInstanceOf(ValidationError);
    },
  );
});
