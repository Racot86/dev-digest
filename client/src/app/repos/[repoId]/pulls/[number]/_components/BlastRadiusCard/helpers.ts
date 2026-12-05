import type { BlastCaller, BlastDegradedReason, BlastRadius, BlastStats } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";

export type StatKey = keyof BlastStats;

/** GitHub link opening the caller's line on the PR head, or null when it cannot be built. */
export function callerHref(
  repoFullName: string | null | undefined,
  headSha: string | null | undefined,
  caller: Pick<BlastCaller, "file" | "line">,
): string | null {
  if (!repoFullName || !headSha) return null;
  return githubBlobUrl(repoFullName, headSha, caller.file, caller.line);
}

export function callerLabel(caller: Pick<BlastCaller, "file" | "line">): string {
  return `${caller.file}:${caller.line}`;
}

/** The four summary numbers in display order; keys match the `stat.*` messages. */
export function statItems(stats: BlastStats): { key: StatKey; value: number }[] {
  return [
    { key: "symbols", value: stats.symbols },
    { key: "callers", value: stats.callers },
    { key: "endpoints", value: stats.endpoints },
    { key: "crons", value: stats.crons },
  ];
}

/** Stats from the answer, or derived from the groups for an older payload without `stats`. */
export function statsOf(data: BlastRadius): BlastStats {
  if (data.stats) return data.stats;
  const endpoints = new Set([
    ...data.downstream.flatMap((d) => d.endpoints_affected),
    ...(data.unattributed_endpoints ?? []),
  ]);
  const crons = new Set(data.downstream.flatMap((d) => d.crons_affected));
  return {
    symbols: data.changed_symbols.length,
    callers: data.downstream.reduce((n, d) => n + d.callers.length, 0),
    endpoints: endpoints.size,
    crons: crons.size,
  };
}

/** Message key (inside the `blast` namespace) for the degraded reason. */
export function reasonKey(reason: BlastDegradedReason | undefined) {
  return `reason.${reason ?? "no_data"}` as const;
}
