/* Pure helpers for the Files changed tab: which findings count as "latest",
   and how the server's smart-diff grouping maps onto the PR's files. */
import type {
  FindingRecord,
  PrFile,
  ReviewRecord,
  SmartDiff,
  SmartDiffRole,
} from "@devdigest/shared";
import type { DiffTarget } from "@/components/diff-viewer";

export interface DiffGroupView {
  role: SmartDiffRole;
  files: PrFile[];
  /** Files (not lines) of this group that carry at least one finding. */
  filesWithFindings: number;
}

/** Newer wins; same timestamp → higher id wins (order-independent). */
function isNewer(a: ReviewRecord, b: ReviewRecord): boolean {
  if (a.created_at !== b.created_at) return a.created_at > b.created_at;
  return a.id > b.id;
}

/** Findings of the latest `review` of each agent (mirror of server `pickLatestReviews`). */
export function latestReviewFindings(reviews: ReviewRecord[]): FindingRecord[] {
  const latest = new Map<string, ReviewRecord>();
  for (const r of reviews) {
    if (r.kind !== "review") continue;
    const key = r.agent_id ?? "";
    const cur = latest.get(key);
    if (!cur || isNewer(r, cur)) latest.set(key, r);
  }
  return [...latest.values()].flatMap((r) => r.findings);
}

/** True once at least one review run exists. */
export function hasReview(reviews: ReviewRecord[]): boolean {
  return reviews.some((r) => r.kind === "review");
}

/**
 * Map the route's groups onto the PR's own file objects (they carry the patch).
 * Returns null when the response is missing/incomplete so the caller falls back
 * to the flat original order — files are never dropped.
 */
export function groupFiles(
  prFiles: PrFile[],
  smartDiff: SmartDiff | undefined,
): DiffGroupView[] | null {
  if (!smartDiff) return null;
  const index = new Map(prFiles.map((f, i) => [f.path, i]));
  const seen = new Set<string>();
  for (const g of smartDiff.groups) for (const f of g.files) seen.add(f.path);
  if (seen.size !== index.size || [...index.keys()].some((p) => !seen.has(p))) return null;

  const views: DiffGroupView[] = [];
  for (const g of smartDiff.groups) {
    const present = g.files.filter((f) => index.has(f.path));
    if (present.length === 0) continue;
    const files = present
      .map((f) => prFiles[index.get(f.path)!]!)
      .sort((a, b) => index.get(a.path)! - index.get(b.path)!);
    views.push({
      role: g.role,
      files,
      filesWithFindings: present.filter((f) => f.finding_lines.length > 0).length,
    });
  }
  return views;
}

/**
 * Parse the `?file=&line=` deep-link params. No file → no target; a line that
 * is not an integer >= 1 is dropped (the target then lands on the file header).
 */
export function parseDiffTarget(
  file: string | null | undefined,
  line: string | number | null | undefined,
): DiffTarget | null {
  if (!file) return null;
  const n = typeof line === "number" ? line : line != null && /^\d+$/.test(line) ? Number(line) : NaN;
  return { file, line: Number.isInteger(n) && n >= 1 ? n : null };
}
