/* hooks/blast.ts — React Query hook for the PR blast radius.
     GET /pulls/:id/blast → BlastRadius (always carries stats/limits/degraded). */
"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import type { BlastRadius } from "@devdigest/shared";

/** UI timing: how often to refetch while a degraded answer is awaiting a re-sync. */
export const BLAST_POLL_MS = 3000;

/** Blast radius of a PR. With `poll`, refetches every BLAST_POLL_MS while degraded. */
export function useBlastRadius(
  prId: string | number | null | undefined,
  opts?: { poll?: boolean },
) {
  return useQuery({
    queryKey: ["blast", prId],
    queryFn: () => api.get<BlastRadius>(`/pulls/${prId}/blast`),
    enabled: prId != null,
    refetchInterval: (q) => (opts?.poll && q.state.data?.degraded ? BLAST_POLL_MS : false),
  });
}
