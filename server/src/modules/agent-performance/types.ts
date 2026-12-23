/** Inputs of the pure aggregation; the repository produces them. */
export interface RunRecord {
  runId: string;
  /** Null when the agent no longer exists in the workspace. */
  agentId: string | null;
  agentName: string | null;
  provider: string | null;
  model: string | null;
  status: string | null;
  ranAt: Date;
  durationMs: number | null;
  costUsd: number | null;
  findingsCount: number | null;
}

export interface DecisionRecord {
  runId: string;
  severity: string;
  acceptedAt: Date | null;
  dismissedAt: Date | null;
}

export interface AgentRef {
  id: string;
  name: string;
}

export interface RunWindow {
  from: Date;
  /** Exclusive upper bound; null = open (rolling periods end "now"). */
  toExclusive: Date | null;
}
