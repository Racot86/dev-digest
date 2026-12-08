import type { MergedPrMeta, PrHistoryItem } from '@devdigest/shared';

export interface HistoryCandidate {
  pr: MergedPrMeta;
  files: string[];
}

/**
 * Pure: candidates (newest first) -> history items for the PRs that share at
 * least one path with `currentFiles`. `files_overlap` is the sorted shared
 * paths; `notes` is derived text, no model. Candidate order is preserved.
 */
export function buildHistory(
  currentFiles: string[],
  candidates: HistoryCandidate[],
  max: number,
): PrHistoryItem[] {
  const current = new Set(currentFiles);
  if (current.size === 0) return [];
  const out: PrHistoryItem[] = [];
  for (const { pr, files } of candidates) {
    const overlap = [...new Set(files.filter((f) => current.has(f)))].sort((a, b) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    if (overlap.length === 0) continue;
    out.push({
      pr_number: pr.number,
      title: pr.title,
      merged_at: pr.merged_at,
      author: pr.author,
      files_overlap: overlap,
      notes: `${overlap.length} of ${current.size} changed files`,
    });
    if (out.length >= max) break;
  }
  return out;
}
