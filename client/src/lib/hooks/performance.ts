/* hooks/performance.ts — read-only queries of the agent performance endpoints.
   Type-only imports from @devdigest/shared (a runtime import breaks the Next build). */
"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import type { AgentPerformanceReport, AgentStatsReport } from "@devdigest/shared";
import { periodQuery, type Period } from "../period";

export function useAgentPerformance(period: Period) {
  const query = periodQuery(period);
  return useQuery({
    queryKey: ["agent-performance", query],
    queryFn: () => api.get<AgentPerformanceReport>(`/agent-performance?${query}`),
    // Accept / dismiss happens on other pages; never show a cached rate silently.
    refetchOnMount: "always",
  });
}

export function useAgentStats(agentId: string, period: Period) {
  const query = periodQuery(period);
  return useQuery({
    queryKey: ["agent-stats", agentId, query],
    queryFn: () => api.get<AgentStatsReport>(`/agents/${agentId}/stats?${query}`),
    refetchOnMount: "always",
  });
}
