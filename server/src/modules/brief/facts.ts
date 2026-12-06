import fs from 'node:fs/promises';
import type { BlastRadius, BriefMissingContext, BriefMissingReason, RepoRef } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { ValidationError } from '../../platform/errors.js';
import { BlastService } from '../blast/service.js';
import { resolveSpecPaths } from '../project-context/injection.js';
import { readDocument } from '../project-context/documents.js';
import { classifyFile } from '../smart-diff/classify.js';
import { getStoredIntent } from './repository.js';
import { FIELD_MAX_CHARS } from './constants.js';
import type {
  BriefFacts,
  BriefFactsInput,
  BriefLinkedIssue,
  BriefLogger,
  BriefPr,
  BriefSpecDoc,
} from './types.js';

export type BriefFactsContainer = Pick<
  Container,
  'db' | 'repoIntel' | 'config' | 'github' | 'git' | 'agentsRepo'
>;

/** Log only the error name and message, never the full stringified error. */
function safeErr(err: unknown): { name: string; message: string } {
  return err instanceof Error
    ? { name: err.name, message: err.message }
    : { name: 'UnknownError', message: 'non-error thrown' };
}

/** `readDocument` signals a missing file as a ValidationError carrying the errno code. */
function specReadReason(err: unknown): BriefMissingReason {
  if (err instanceof ValidationError) return /\(ENOENT\)/.test(err.message) ? 'not_found' : 'blocked';
  if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return 'not_found';
  return 'unreadable';
}

/**
 * Collect the facts the brief prompt may use. Best-effort: every source that is
 * missing becomes a `missing` entry, nothing here throws. Uses STORED intent only
 * and never calls a model.
 */
export function createBriefFacts(container: BriefFactsContainer): BriefFacts {
  return {
    async collect(workspaceId: string, pr: BriefPr, log: BriefLogger): Promise<BriefFactsInput> {
      const missing: BriefMissingContext[] = [];
      const repoRef: RepoRef = { owner: pr.owner, name: pr.name };

      // Intent: stored only.
      let intent: BriefFactsInput['intent'] = null;
      try {
        intent = await getStoredIntent(container.db, workspaceId, pr.id);
      } catch (err) {
        log.warn({ err: safeErr(err), prId: pr.id }, 'brief: stored intent unreadable');
      }
      if (!intent) missing.push({ source: 'intent', reason: 'not_stored' });

      // Files: role + churn + changed line ranges (no patch).
      const files = pr.files.map((f) => ({
        path: f.path,
        role: classifyFile(f.path),
        additions: f.additions,
        deletions: f.deletions,
        ranges: f.ranges ?? [],
      }));

      // Blast radius.
      let blast: BlastRadius | null = null;
      try {
        blast = await new BlastService(container).getForPr(workspaceId, pr.id, log);
      } catch (err) {
        log.warn({ err: safeErr(err), prId: pr.id }, 'brief: blast radius unavailable');
        missing.push({ source: 'blast', reason: 'no_data' });
      }

      // Spec docs: union of enabled agents' and their enabled skills' attached paths.
      const specs: BriefSpecDoc[] = [];
      try {
        const agents = (await container.agentsRepo.listEnabled(workspaceId)).sort((a, b) => {
          const d = a.createdAt.getTime() - b.createdAt.getTime();
          return d !== 0 ? d : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
        });
        const paths: string[] = [];
        for (const agent of agents) {
          const linked = await container.agentsRepo.linkedSkills(agent.id);
          paths.push(
            ...resolveSpecPaths({
              agentPaths: agent.attachedDocPaths ?? [],
              loadedSkills: linked
                .filter((l) => l.skill.enabled)
                .map((l) => ({ paths: l.skill.attachedDocPaths ?? [] })),
            }),
          );
        }
        const union = resolveSpecPaths({ agentPaths: paths, loadedSkills: [] });
        if (union.length === 0) {
          missing.push({ source: 'specs', reason: 'none_attached' });
        } else {
          const cloneThere = await fs
            .access(container.git.clonePathFor(repoRef))
            .then(() => true)
            .catch(() => false);
          if (!cloneThere) {
            missing.push({ source: 'specs', reason: 'clone_absent' });
          } else {
            for (const path of union) {
              try {
                specs.push({ path, text: await readDocument(container.git, repoRef, path) });
              } catch (err) {
                missing.push({ source: path.slice(0, FIELD_MAX_CHARS), reason: specReadReason(err) });
              }
            }
          }
        }
      } catch (err) {
        log.warn({ err: safeErr(err), prId: pr.id }, 'brief: spec docs unavailable');
        missing.push({ source: 'specs', reason: 'none_attached' });
      }

      // Linked issue: first github ref that resolves.
      const linkedIssue = await resolveLinkedIssue(container, pr, repoRef, log, missing);

      return { title: pr.title, body: pr.body, intent, files, blast, linkedIssue, specs, missing };
    },
  };
}

interface IssueRef {
  target: RepoRef;
  number: number;
  /** Bare `#N`: may be a PR on GitHub's issues API. */
  bare: boolean;
}

const MAX_ISSUE_ATTEMPTS = 10;
// Alternation order matters at equal index: URL, then owner/repo#N, then bare #N.
const ISSUE_REF_RE =
  /https?:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/issues\/(\d+)(?![\w])|(?<![\w/.-])([\w.-]+)\/([\w.-]+)#(\d+)(?!\w)|(?<![\w/&#.-])#(\d+)(?!\w)/g;

/** GitHub issue references in source order of `body` (deduplicated). PR URLs are never matched. */
export function parseIssueRefsInOrder(body: string | null | undefined, repoRef: RepoRef): IssueRef[] {
  const out: IssueRef[] = [];
  const seen = new Set<string>();
  for (const m of (body ?? '').matchAll(ISSUE_REF_RE)) {
    const ref: IssueRef = m[1]
      ? { target: { owner: m[1], name: m[2]! }, number: Number(m[3]), bare: false }
      : m[4]
        ? { target: { owner: m[4], name: m[5]! }, number: Number(m[6]), bare: false }
        : { target: repoRef, number: Number(m[7]), bare: true };
    const key = `${ref.target.owner}/${ref.target.name}#${ref.number}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(ref);
  }
  return out;
}

async function resolveLinkedIssue(
  container: BriefFactsContainer,
  pr: BriefPr,
  repoRef: RepoRef,
  log: BriefLogger,
  missing: BriefMissingContext[],
): Promise<BriefLinkedIssue | null> {
  // Only the PR's own repo: a PR body must not make the server fetch other (private) repos with the user's token.
  const own = `${repoRef.owner}/${repoRef.name}`.toLowerCase();
  const refs = parseIssueRefsInOrder(pr.body, repoRef)
    .filter((r) => `${r.target.owner}/${r.target.name}`.toLowerCase() === own)
    .slice(0, MAX_ISSUE_ATTEMPTS);
  if (refs.length === 0) {
    missing.push({ source: 'linked_issue', reason: 'no_linked_issue' });
    return null;
  }
  let github;
  try {
    github = await container.github();
  } catch (err) {
    log.warn({ err: safeErr(err), prId: pr.id }, 'brief: no GitHub client for linked issue');
    missing.push({ source: 'linked_issue', reason: 'unresolvable' });
    return null;
  }
  for (const ref of refs) {
    try {
      const issue = await github.getIssue(ref.target, ref.number);
      // GitHub's issues API also returns PRs (marked with `pull_request`): skip those.
      if ((issue as { pull_request?: unknown }).pull_request) continue;
      return { title: issue.title, body: issue.body ?? null };
    } catch {
      // try the next reference
    }
  }
  missing.push({ source: 'linked_issue', reason: 'unresolvable' });
  return null;
}
