import { readFileSync } from 'node:fs';
import path from 'node:path';
import { RunnerError } from './errors.js';

/** Skill slugs as the studio exports them; anything else (`..`, `/`) is refused. */
const SKILL_SLUG = /^[a-z0-9][a-z0-9_-]*$/;

/**
 * Loads the checked-in `.devdigest/skills/<slug>.md` bodies referenced by the
 * manifest's `skills` slugs, in order. These are RESOLVED skill bodies (not
 * slugs) — `reviewPullRequest` (reviewer-core) takes strings, exactly like the
 * studio resolves slugs to DB rows before calling the same engine (AC-36
 * parity: both callers hand the engine already-resolved bodies).
 */
export function loadSkillBodies(
  devdigestDir: string,
  slugs: readonly string[],
  readFile: typeof readFileSync = readFileSync,
): string[] {
  const skillsDir = path.resolve(devdigestDir, 'skills');
  return slugs.map((slug) => {
    // The manifest comes from the checked-out repo: a slug must not escape `.devdigest/skills`.
    if (!SKILL_SLUG.test(slug)) {
      throw new RunnerError(`Invalid skill slug '${slug}' (expected lowercase letters, digits, '-' or '_')`);
    }
    const skillPath = path.join(skillsDir, `${slug}.md`);
    if (!skillPath.startsWith(skillsDir + path.sep)) {
      throw new RunnerError(`Skill slug '${slug}' resolves outside the skills directory`);
    }
    try {
      return readFile(skillPath, 'utf8') as unknown as string;
    } catch (err) {
      throw new RunnerError(
        `Skill file for slug '${slug}' not found at ${skillPath}: ${(err as Error).message}`,
      );
    }
  });
}
