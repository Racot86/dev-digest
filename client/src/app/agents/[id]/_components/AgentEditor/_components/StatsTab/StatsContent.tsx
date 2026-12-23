"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Sparkline } from "@devdigest/ui";
import type { AgentStatsReport } from "@devdigest/shared";
import {
  AcceptRate,
  formatDateTime,
  formatDuration,
  performanceStyles as ps,
  StatCard,
} from "@/components/performance";
import { formatCost } from "@/lib/cost";
import { ModelSplit } from "./ModelSplit";

export function StatsContent({ stats }: { stats: AgentStatsReport }) {
  const t = useTranslations("agentPerformance");
  const severity = stats.findings_by_severity;

  return (
    <>
      <div style={ps.cards}>
        <StatCard
          label={t("table.runs")}
          value={stats.runs}
          note={
            <>
              {t("stats.lastRun", { time: formatDateTime(stats.last_run_at) })}
              {stats.in_progress_runs > 0 && <div>{t("inProgress", { count: stats.in_progress_runs })}</div>}
            </>
          }
        />
        <StatCard
          label={t("summary.totalCost")}
          value={formatCost(stats.total_cost_usd)}
          note={t("unpriced", { count: stats.unpriced_runs, runs: stats.runs })}
        />
        <StatCard label={t("table.avgCost")} value={formatCost(stats.avg_cost_usd)} />
        <StatCard label={t("table.avgDuration")} value={formatDuration(stats.avg_latency_ms)} />
        <StatCard
          label={t("table.acceptRate")}
          value={<AcceptRate metrics={stats} minDecided={stats.min_decided} />}
          note={t("runCount", { count: stats.runs })}
        />
        <StatCard
          label={t("stats.findings")}
          value={stats.findings_total}
          note={
            <>
              <div>
                {t("stats.decisions", { accepted: stats.accepted, dismissed: stats.dismissed, pending: stats.pending })}
              </div>
              <div>
                {t("stats.severity", {
                  critical: severity.CRITICAL,
                  warning: severity.WARNING,
                  suggestion: severity.SUGGESTION,
                })}
              </div>
            </>
          }
        />
        <StatCard
          label={t("stats.perRun")}
          value={stats.avg_findings_per_run == null ? "—" : stats.avg_findings_per_run.toFixed(1)}
          note={
            stats.trend.length > 1 ? (
              <span role="img" aria-label={t("stats.trend")}>
                <Sparkline data={stats.trend.map((p) => p.value)} w={120} />
              </span>
            ) : undefined
          }
        />
      </div>
      <p style={ps.muted}>
        {t("estimateNote")} {t("smallSampleHint", { min: stats.min_decided })}
      </p>
      <ModelSplit models={stats.models} minDecided={stats.min_decided} />
    </>
  );
}
