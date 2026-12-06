/** Max new-side ranges kept per file. */
export const MAX_RANGES_PER_FILE = 8;

export type LineRange = [start: number, end: number];

// Only lines that START with `@@` are headers; hunk body lines start with ' ', '+', '-' or '\'.
const HUNK_HEADER_RE = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;

/**
 * New-side changed line ranges from a unified diff, read ONLY from the hunk headers
 * (`@@ -a,b +c,d @@` -> `c..c+d-1`; a missing count means 1; `d = 0` is a pure deletion
 * and yields no range). Overlapping/adjacent ranges are merged and the result is capped
 * at `max` (the earliest ranges are kept). Pure; hunk bodies are never inspected or returned.
 */
export function parseHunkRanges(patch: string | null | undefined, max = MAX_RANGES_PER_FILE): LineRange[] {
  if (!patch) return [];
  const found: LineRange[] = [];
  for (const line of patch.split('\n')) {
    if (!line.startsWith('@@')) continue;
    const m = HUNK_HEADER_RE.exec(line);
    if (!m) continue;
    const start = Number(m[1]);
    const count = m[2] === undefined ? 1 : Number(m[2]);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(count) || start < 1 || count < 1) continue;
    found.push([start, start + count - 1]);
  }
  found.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: LineRange[] = [];
  for (const r of found) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1] + 1) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  return merged.slice(0, Math.max(0, max));
}
