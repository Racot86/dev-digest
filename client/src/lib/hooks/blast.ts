/* hooks/blast.ts — React Query hooks for the PR blast radius and prior-PR history.
     GET /pulls/:id/blast   → BlastRadius (always carries stats/limits/degraded)
     GET /pulls/:id/history → PrHistory (server-cached) */
"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import type { BlastDegradedReason, BlastRadius, PrHistory } from "@devdigest/shared";

/** UI timing: how often to refetch while a degraded answer is awaiting a re-sync. */
export const BLAST_POLL_MS = 3000;

/** Degraded reasons a re-index cannot cure — polling for them is pointless. */
export const BLAST_UNCURABLE_REASONS: readonly BlastDegradedReason[] = [
  "no_changed_files",
  "flag_off",
  "repo_too_large",
];

/** True while a re-sync could still turn this (degraded) answer into a healthy one. */
export function isCurableDegraded(data: Pick<BlastRadius, "degraded" | "reason"> | undefined): boolean {
  if (!data || data.degraded !== true) return false;
  return !(data.reason && BLAST_UNCURABLE_REASONS.includes(data.reason));
}

/** Refetch interval: only while polling is on AND the answer is still curable-degraded. */
export function blastPollInterval(
  data: Pick<BlastRadius, "degraded" | "reason"> | undefined,
  poll: boolean | undefined,
): number | false {
  return poll && isCurableDegraded(data) ? BLAST_POLL_MS : false;
}

/** Blast radius of a PR. With `poll`, refetches every BLAST_POLL_MS while curable-degraded. */
export function useBlastRadius(
  prId: string | number | null | undefined,
  opts?: { poll?: boolean },
) {
  return useQuery({
    queryKey: ["blast", prId],
    queryFn: () => api.get<BlastRadius>(`/pulls/${prId}/blast`),
    enabled: prId != null,
    refetchInterval: (q) => blastPollInterval(q.state.data, opts?.poll),
  });
}

/** Prior merged PRs that touched the same files. A failing route reads as "none found". */
export function usePrHistory(prId: string | number | null | undefined, enabled = true) {
  return useQuery({
    queryKey: ["pr-history", prId],
    queryFn: () => api.get<PrHistory>(`/pulls/${prId}/history`),
    enabled: enabled && prId != null,
    retry: false,
  });
}
