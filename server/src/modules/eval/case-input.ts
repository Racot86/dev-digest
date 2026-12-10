import type {
  EvalCaseInputSnapshot,
  EvalCaseInputFile,
  Finding,
  UnifiedDiff,
} from '@devdigest/shared';
import { groundFindings } from '../../platform/grounding.js';
import { ValidationError } from '../../platform/errors.js';
// The single sanctioned adapters import of the eval module (plan T4): parsing is pure.
import { parseUnifiedDiff } from '../../adapters/git/diff-parser.js';
import { MAX_CHANGED_LINES, MAX_DIFF_BYTES } from './constants.js';
import type { FindingSource } from './types.js';

const META_TITLE_MAX = 500;
const META_BODY_MAX = 20_000;

/**
 * Server-side derivation + validation of an eval case input (AC-13, AC-13a, AC-13b, AC-14).
 * Pure: no db, no network. All sizes are UTF-8 bytes (`Buffer.byteLength`).
 */

export type CaseInputRefusalReason = 'diff_empty' | 'diff_unparseable' | 'diff_too_large';

/** Refusal to build an input (422). `details.reason` carries the machine-readable code. */
export class CaseInputRefusal extends ValidationError {
  constructor(public readonly reason: CaseInputRefusalReason, message: string) {
    super(message, { reason });
  }
}

export type { FindingSource };

export interface DerivedCaseInput {
  input: EvalCaseInputSnapshot;
  source_pr_id: string;
  source_head_sha: string;
  pr_head_sha: string;
  reviewed_head_sha: string | null;
  head_sha_mismatch: boolean;
  narrowed_to_file: boolean;
  notice?: string;
}

type SourceFile = FindingSource['files'][number];

const bytes = (s: string): number => Buffer.byteLength(s, 'utf8');

/** Assemble a unified diff from stored `pr_files` patches (files without a patch are skipped). */
function assembleDiff(files: SourceFile[]): string {
  const parts: string[] = [];
  for (const f of files) {
    if (!f.patch) continue;
    parts.push(`diff --git a/${f.path} b/${f.path}`, `--- a/${f.path}`, `+++ b/${f.path}`, f.patch);
  }
  return parts.join('\n');
}

const changedLines = (files: SourceFile[]): number =>
  files.reduce((n, f) => n + f.additions + f.deletions, 0);

const fits = (files: SourceFile[], diff: string): boolean =>
  changedLines(files) <= MAX_CHANGED_LINES && bytes(diff) <= MAX_DIFF_BYTES;

function toInputFiles(files: SourceFile[]): EvalCaseInputFile[] {
  return files
    .filter((f) => !!f.patch)
    .map((f) => ({
      path: f.path,
      previous_path: null,
      status: 'modified',
      additions: f.additions,
      deletions: f.deletions,
    }));
}

/**
 * AC-13: full PR diff when it fits (<= 2000 changed lines and <= 512 KB), otherwise only the
 * finding's file with a notice; refuse (`diff_empty | diff_unparseable | diff_too_large`) when
 * nothing usable fits. AC-13a: input + provenance come only from stored PR data.
 * AC-13b: `head_sha_mismatch` compares the PR's current head to `last_reviewed_sha`.
 */
export function deriveInputFromFinding(
  source: FindingSource,
  finding: FindingSource['finding'] = source.finding,
): DerivedCaseInput {
  const withPatch = source.files.filter((f) => !!f.patch);
  if (withPatch.length === 0 || assembleDiff(withPatch).trim() === '') {
    throw new CaseInputRefusal('diff_empty', 'The stored pull request diff is empty');
  }

  let chosen = withPatch;
  let narrowed = false;
  let diff = assembleDiff(chosen);
  if (!fits(chosen, diff)) {
    chosen = withPatch.filter((f) => f.path === finding.file);
    diff = assembleDiff(chosen);
    if (chosen.length === 0 || !fits(chosen, diff)) {
      throw new CaseInputRefusal(
        'diff_too_large',
        `The pull request diff exceeds ${MAX_CHANGED_LINES} changed lines or ${MAX_DIFF_BYTES} bytes, and the finding's file alone does not fit`,
      );
    }
    narrowed = true;
  }

  const parsed = parseCaseDiff(diff);
  if (parsed.files.length === 0 || parsed.files.every((f) => f.hunks.length === 0)) {
    throw new CaseInputRefusal('diff_unparseable', 'The stored pull request diff could not be parsed');
  }

  const { pr } = source;
  const reviewed = pr.lastReviewedSha;
  return {
    input: {
      diff,
      files: toInputFiles(chosen),
      meta: {
        // Clamp to the contract limits: GitHub allows longer bodies than EvalCaseInputMeta.
        title: pr.title?.slice(0, META_TITLE_MAX) ?? null,
        body: pr.body?.slice(0, META_BODY_MAX) ?? null,
        repo_full_name: source.repoFullName,
        pr_number: pr.number,
        base_sha: null,
        head_sha: pr.headSha,
      },
    },
    source_pr_id: pr.id,
    source_head_sha: pr.headSha,
    pr_head_sha: pr.headSha,
    reviewed_head_sha: reviewed,
    head_sha_mismatch: reviewed !== null && reviewed !== pr.headSha,
    narrowed_to_file: narrowed,
    ...(narrowed
      ? { notice: `The full pull request diff is too large; the case input is limited to ${finding.file}.` }
      : {}),
  };
}

/** Parse a stored case diff (the only parse entry point for the eval module). */
export function parseCaseDiff(diff: string): UnifiedDiff {
  return parseUnifiedDiff(diff);
}

export interface ExpectationRange {
  file: string;
  start_line: number;
  end_line: number;
}

/**
 * AC-14: `file` must be an exact parsed path; both endpoints must lie inside ONE hunk's new-side
 * span (no declared-range fallback); and grounding must keep a synthetic finding there.
 * Throws `ValidationError` whose `details.field` names `file` / `start_line` / `end_line`.
 */
export function validateExpectation(input: Pick<EvalCaseInputSnapshot, 'diff'>, exp: ExpectationRange): void {
  const fail = (field: 'file' | 'start_line' | 'end_line', message: string): never => {
    throw new ValidationError(message, { field });
  };
  const parsed = parseCaseDiff(input.diff);
  const file = parsed.files.find((f) => f.path === exp.file);
  if (!file) return fail('file', `file '${exp.file}' is not in the case diff`);
  if (exp.end_line < exp.start_line) return fail('end_line', 'end_line must be >= start_line');

  const spans = file.hunks
    .filter((h) => h.newLineNumbers.length > 0)
    .map((h) => {
      // Loop, not Math.min(...arr): spreading a huge hunk would overflow the call stack.
      let lo = Infinity;
      let hi = -Infinity;
      for (const n of h.newLineNumbers) {
        if (n < lo) lo = n;
        if (n > hi) hi = n;
      }
      return { lo, hi };
    });
  const within = (n: number) => spans.filter((s) => n >= s.lo && n <= s.hi);
  const startHunks = within(exp.start_line);
  if (startHunks.length === 0) {
    return fail('start_line', `start_line ${exp.start_line} is not on a new-side hunk line of '${exp.file}'`);
  }
  const endHunks = within(exp.end_line);
  if (endHunks.length === 0) {
    return fail('end_line', `end_line ${exp.end_line} is not on a new-side hunk line of '${exp.file}'`);
  }
  if (!startHunks.some((s) => endHunks.includes(s))) {
    return fail('end_line', 'start_line and end_line must lie inside the same diff hunk');
  }

  const synthetic: Finding = {
    id: 'eval-expectation',
    severity: 'WARNING',
    category: 'bug',
    title: 'expectation',
    file: exp.file,
    start_line: exp.start_line,
    end_line: exp.end_line,
    rationale: '',
    confidence: 1,
  };
  if (groundFindings([synthetic], parsed).kept.length === 0) {
    fail('start_line', 'the expected range would be dropped by citation grounding');
  }
}
