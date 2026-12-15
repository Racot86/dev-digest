import type { AgentColumn, AgentRunEstimate, FindingGroup, Severity } from "@devdigest/shared";
import { AGENT_COLORS, SEVERITY_ORDER } from "./constants";

export function agentColor(index: number): string {
  return AGENT_COLORS[index % AGENT_COLORS.length] ?? AGENT_COLORS[0];
}

/** Seconds with one decimal, "—" when unknown. */
export function formatSeconds(ms: number | null | undefined): string {
  return ms == null ? "—" : (ms / 1000).toFixed(1);
}

/** Summary of the estimate for the selected agents (pure). */
export interface EstimateSummary {
  /** Slowest known agent (parallel fan-out) in ms; null when nothing is known. */
  durationMs: number | null;
  /** Sum of the known per-agent costs; null when nothing is known. */
  costUsd: number | null;
  /** Selected agents without any history. */
  missing: number;
}

export function formatEstimate(
  selectedIds: string[],
  estimates: AgentRunEstimate[] | undefined,
): EstimateSummary {
  const byAgent = new Map((estimates ?? []).map((e) => [e.agent_id, e]));
  let durationMs: number | null = null;
  let costUsd: number | null = null;
  let missing = 0;
  for (const id of selectedIds) {
    const e = byAgent.get(id);
    if (!e || e.samples === 0 || e.avg_duration_ms == null) {
      missing += 1;
      continue;
    }
    durationMs = Math.max(durationMs ?? 0, e.avg_duration_ms);
    if (e.avg_cost_usd != null) costUsd = (costUsd ?? 0) + e.avg_cost_usd;
  }
  return { durationMs, costUsd, missing };
}

/** URL of the Configure screen, optionally prefilled. */
export function configureHref(repoId: string, prId?: string, agentIds?: string[]): string {
  const sp = new URLSearchParams({ view: "configure" });
  if (prId) sp.set("pr", prId);
  if (agentIds && agentIds.length > 0) sp.set("agents", agentIds.join(","));
  return `/repos/${repoId}/multi-agent?${sp.toString()}`;
}

/** True when the group holds findings from at least two distinct agent runs. */
export function spansAgents(group: FindingGroup): boolean {
  return new Set(group.members.map((m) => m.run_id)).size >= 2;
}

/** Groups to show: only conflicts, or every multi-agent / conflicting group. */
export function visibleGroups(groups: FindingGroup[], onlyConflicts: boolean): FindingGroup[] {
  return groups.filter((g) => (onlyConflicts ? g.is_conflict : spansAgents(g) || g.is_conflict));
}

/** Findings of a column, most severe first (stable within a severity). */
export function sortedFindings(column: AgentColumn): AgentColumn["findings"] {
  const rank = (s: Severity) => SEVERITY_ORDER.indexOf(s);
  return [...column.findings].sort((a, b) => rank(a.severity) - rank(b.severity));
}

/** Tab-strip score colour: >=70 ok, >=50 warn, else crit. */
export function scoreColor(score: number | null): string {
  if (score == null) return "var(--text-muted)";
  return score >= 70 ? "var(--ok)" : score >= 50 ? "var(--warn)" : "var(--crit)";
}

/** Split a comma-separated ?agents= param. */
export function parseIds(raw: string | null): string[] | null {
  if (!raw) return null;
  const ids = raw.split(",").map((x) => x.trim()).filter(Boolean);
  return ids.length > 0 ? ids : null;
}
