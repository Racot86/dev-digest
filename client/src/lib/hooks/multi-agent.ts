/* hooks/multi-agent.ts — React Query hooks for the Multi-Agent Review page.
   Query keys: ["multi-agent-runs", repoId], ["multi-agent-run", id],
   ["multi-agent-estimates"]. */
"use client";

import React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api";
import type {
  AgentRunEstimate,
  MultiAgentRun,
  MultiAgentRunListItem,
  PrDetail,
  ReviewRunResponse,
} from "@devdigest/shared";

/** Poll cadence (ms) while any column is still running. */
const POLL_MS = 2000;

/** The newest multi-agent runs of a repo (max 10, newest first). */
export function useMultiAgentRuns(repoId: string | null | undefined) {
  return useQuery({
    queryKey: ["multi-agent-runs", repoId],
    queryFn: () => api.get<MultiAgentRunListItem[]>(`/repos/${repoId}/multi-agent-runs`),
    enabled: !!repoId,
  });
}

/** One group run with its columns; polls until no column is `running`. */
export function useMultiAgentRun(id: string | null | undefined) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["multi-agent-run", id],
    queryFn: () => api.get<MultiAgentRun>(`/multi-agent-runs/${id}`),
    enabled: !!id,
    refetchInterval: (q) =>
      q.state.data?.columns.some((c) => c.status === "running") ? POLL_MS : false,
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 2,
  });

  // When a run leaves `running`, refresh the history-derived caches.
  const running = query.data?.columns.some((c) => c.status === "running") ?? false;
  const wasRunning = React.useRef(false);
  React.useEffect(() => {
    if (wasRunning.current && !running) {
      qc.invalidateQueries({ queryKey: ["multi-agent-estimates"] });
      qc.invalidateQueries({ queryKey: ["multi-agent-runs"] });
    }
    wasRunning.current = running;
  }, [running, qc]);

  return query;
}

/** Per-agent average duration/cost over the last <=10 done runs. */
export function useAgentRunEstimates() {
  return useQuery({
    queryKey: ["multi-agent-estimates"],
    queryFn: () => api.get<AgentRunEstimate[]>("/multi-agent/estimates"),
    refetchOnMount: "always",
  });
}

export interface StartMultiAgentInput {
  repoId: string;
  prId: string;
  agentIds: string[];
}

/**
 * Start a multi-agent review. The PR detail is fetched first (the same call the
 * PR page makes) so the server's diff/head is fresh before the fan-out.
 */
export function useStartMultiAgentRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ prId, agentIds }: StartMultiAgentInput) => {
      const pr = await api.get<PrDetail>(`/pulls/${prId}`);
      const res = await api.post<ReviewRunResponse>(`/pulls/${prId}/review`, { agentIds });
      return { ...res, pr_number: pr.number };
    },
    onSuccess: (_d, { repoId, prId }) => {
      qc.invalidateQueries({ queryKey: ["multi-agent-runs", repoId] });
      qc.invalidateQueries({ queryKey: ["pr-runs", prId] });
      qc.invalidateQueries({ queryKey: ["multi-agent-estimates"] });
    },
  });
}
