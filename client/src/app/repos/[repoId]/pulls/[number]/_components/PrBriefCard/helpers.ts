import type { PrFile, ReviewRecord } from "@devdigest/shared";
import { KNOWN_MISSING_SOURCES, SEVERITY_ORDER } from "./constants";

/** Newest `kind === 'review'` record that carries a verdict, or null. */
export function latestVerdictReview(reviews: readonly ReviewRecord[] | undefined): ReviewRecord | null {
  let best: ReviewRecord | null = null;
  for (const r of reviews ?? []) {
    if (r.kind !== "review" || r.verdict == null) continue;
    if (!best || Date.parse(r.created_at) > Date.parse(best.created_at)) best = r;
  }
  return best;
}

export function isInPrDiff(files: readonly PrFile[], path: string): boolean {
  return files.some((f) => f.path === path);
}

/** Split `path` or `path:line` into its parts. */
export function parseFileRef(ref: string): { file: string; line: number | null } {
  const m = /^(.*):(\d+)$/.exec(ref);
  if (!m) return { file: ref, line: null };
  const line = Number(m[2]);
  return { file: m[1] ?? ref, line: line >= 1 ? line : null };
}

/** Translation key (under `brief.missing.source`) for a source, or null for a spec path. */
export function missingLabelKey(source: string): (typeof KNOWN_MISSING_SOURCES)[number] | null {
  return (KNOWN_MISSING_SOURCES as readonly string[]).includes(source)
    ? (source as (typeof KNOWN_MISSING_SOURCES)[number])
    : null;
}

export function severityRank(sev: (typeof SEVERITY_ORDER)[number]): number {
  return SEVERITY_ORDER.indexOf(sev);
}
