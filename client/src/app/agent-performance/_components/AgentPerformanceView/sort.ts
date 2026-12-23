import type { PerfAgentRow } from "@devdigest/shared";

export type SortKey = "agent" | "runs" | "avgCost" | "avgDuration" | "acceptRate" | "lastRun";
export interface Sort {
  key: SortKey;
  dir: "asc" | "desc";
}

const VALUE: Record<SortKey, (r: PerfAgentRow) => number | string | null> = {
  agent: (r) => r.agent_name?.toLowerCase() ?? null,
  runs: (r) => r.runs,
  avgCost: (r) => r.avg_cost_usd,
  avgDuration: (r) => r.avg_duration_ms,
  acceptRate: (r) => r.accept_rate,
  lastRun: (r) => r.last_run_at,
};

/** Sufficient samples first, then small samples, then no decisions — in both directions. */
const sampleRank = (r: PerfAgentRow) => (r.accept_rate == null ? 2 : r.small_sample ? 1 : 0);

export function sortRows(rows: readonly PerfAgentRow[], { key, dir }: Sort): PerfAgentRow[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (key === "acceptRate") {
      const rank = sampleRank(a) - sampleRank(b);
      if (rank !== 0) return rank;
    }
    const x = VALUE[key](a);
    const y = VALUE[key](b);
    // Missing values stay at the bottom whatever the direction.
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    return x < y ? -sign : x > y ? sign : 0;
  });
}

export function nextSort(current: Sort, key: SortKey): Sort {
  if (current.key === key) return { key, dir: current.dir === "asc" ? "desc" : "asc" };
  return { key, dir: key === "agent" ? "asc" : "desc" };
}
