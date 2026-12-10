/* hooks/brief.ts — React Query hooks for the PR Brief (cached read + explicit generate). */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { PrBriefResponse } from "@devdigest/shared";

/** Read the stored brief for a PR. Never triggers a model call. */
export function useBrief(prId: string | number | null | undefined) {
  return useQuery({
    queryKey: ["brief", prId],
    queryFn: () => api.get<PrBriefResponse>(`/pulls/${prId}/brief`),
    enabled: prId != null,
  });
}

/** Generate / refresh the brief; on success the cache holds the new response. */
export function useGenerateBrief(prId: string | number | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<PrBriefResponse>(`/pulls/${prId}/brief/generate`),
    onSuccess: (data) => qc.setQueryData(["brief", prId], data),
  });
}
