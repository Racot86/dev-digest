import { BLAST_UNCURABLE_REASONS } from "@/lib/hooks/blast";
import type { BlastCaller, BlastDegradedReason, BlastRadius, BlastStats } from "@devdigest/shared";
import type blastMessages from "../../../../../../../../messages/en/blast.json";
import { githubBlobUrl } from "@/lib/github-urls";

/** Keys of `blast.json` → `stat`; the stat labels are looked up as `stat.<key>`. */
type StatMessageKey = keyof typeof blastMessages.stat;

/** Display order of the summary numbers; checked against the message keys AND `BlastStats` at compile time. */
const STAT_KEYS = ["symbols", "callers", "endpoints", "crons"] as const satisfies readonly (StatMessageKey & keyof BlastStats)[];
export type StatKey = (typeof STAT_KEYS)[number];
// Every `stat.*` message must have a key here (fails to compile when a message is added without one).
const _allStatMessagesCovered: Exclude<StatMessageKey, StatKey> extends never ? true : never = true;
void _allStatMessagesCovered;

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
  return STAT_KEYS.map((key) => ({ key, value: stats[key] }));
}

const ZERO_STATS: BlastStats = { symbols: 0, callers: 0, endpoints: 0, crons: 0 };

/** The server always sends `stats`; a missing one reads as zeros (no re-derivation from groups). */
export function statsOf(data: Pick<BlastRadius, "stats">): BlastStats {
  return data.stats ?? ZERO_STATS;
}

/** Short locale-formatted date of a merge timestamp ("" when unparsable). UTC keeps it stable across zones. */
export function formatMergedDate(iso: string, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(d);
}

/** Message key (inside the `blast` namespace) for the degraded reason. */
export function reasonKey(reason: BlastDegradedReason | undefined) {
  return `reason.${reason ?? "no_data"}` as const;
}

/** A re-sync button only makes sense when re-indexing can change the answer. */
export function canResync(reason: BlastDegradedReason | undefined): boolean {
  return !(reason && BLAST_UNCURABLE_REASONS.includes(reason));
}
