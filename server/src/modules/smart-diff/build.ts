import type { SmartDiff, SmartDiffRole } from '@devdigest/shared';
import { classifyFile } from './classify.js';
import { SMART_DIFF_ROLE_ORDER } from './constants.js';

export interface SmartDiffFileInput {
  path: string;
  additions: number;
  deletions: number;
}

export interface SmartDiffFindingInput {
  file: string;
  start_line: number;
}

/**
 * Pure builder: PR files + findings -> SmartDiff. Always returns all five role
 * groups in fixed order (empty `files: []` allowed). Files keep input order
 * within a group. Findings for paths not in `files` are ignored.
 */
export function buildSmartDiff(
  files: readonly SmartDiffFileInput[],
  findings: readonly SmartDiffFindingInput[],
): SmartDiff {
  const linesByPath = new Map<string, Set<number>>();
  for (const f of findings) {
    const set = linesByPath.get(f.file) ?? new Set<number>();
    set.add(f.start_line);
    linesByPath.set(f.file, set);
  }

  const byRole = new Map<SmartDiffRole, SmartDiff['groups'][number]['files']>(
    SMART_DIFF_ROLE_ORDER.map((role) => [role, []]),
  );
  let totalLines = 0;
  for (const file of files) {
    totalLines += file.additions + file.deletions;
    byRole.get(classifyFile(file.path))!.push({
      path: file.path,
      additions: file.additions,
      deletions: file.deletions,
      finding_lines: [...(linesByPath.get(file.path) ?? [])].sort((a, b) => a - b),
    });
  }

  return {
    groups: SMART_DIFF_ROLE_ORDER.map((role) => ({ role, files: byRole.get(role)! })),
    split_suggestion: { too_big: false, total_lines: totalLines, proposed_splits: [] },
  };
}
