/* useEvalAction — resolves the FindingCard `evalAction` for one finding:
   null when the owning agent is gone (no button), else the agent id and the
   existing case (if any) for this finding. */
"use client";

import { useAgents } from "@/lib/hooks/agents";
import { useEvalCases } from "@/lib/hooks/eval";

export interface EvalAction {
  agentId: string;
  existingCaseId: string | null;
}

export function useEvalAction(agentId: string | null | undefined, findingId: string): EvalAction | null {
  const { data: agents } = useAgents();
  const exists = !!agentId && !!agents?.some((a) => a.id === agentId);
  const { data: cases } = useEvalCases(exists ? agentId : null);
  if (!exists || !agentId) return null;
  return { agentId, existingCaseId: cases?.find((c) => c.source_finding_id === findingId)?.id ?? null };
}
