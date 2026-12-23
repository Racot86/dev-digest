"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { AgentPerformanceReport } from "@devdigest/shared";
import {
  CostBars,
  formatPercent,
  modelName,
  performanceStyles as ps,
  StatCard,
  type Period,
} from "@/components/performance";
import { formatCost } from "@/lib/cost";
import { AgentTable } from "./AgentTable";

export function Dashboard({ report, period }: { report: AgentPerformanceReport; period: Period }) {
  const t = useTranslations("agentPerformance");
  const { summary, min_decided: min } = report;
  const top = summary.most_active_agent;

  return (
    <>
      <div style={ps.cards}>
        <StatCard
          label={t("summary.totalRuns")}
          value={summary.runs}
          note={report.in_progress_runs > 0 ? t("inProgress", { count: report.in_progress_runs }) : undefined}
        />
        <StatCard
          label={t("summary.totalCost")}
          value={formatCost(summary.total_cost_usd)}
          note={t("unpriced", { count: summary.unpriced_runs, runs: summary.runs })}
        />
        <StatCard
          label={t("summary.avgAcceptRate")}
          value={formatPercent(summary.accept_rate)}
          note={
            <>
              {t("decidedOf", { accepted: summary.accepted, decided: summary.decided })}
              {" · "}
              {t("runCount", { count: summary.runs })}
              {summary.small_sample && <span style={ps.smallSample}>{t("smallSample")}</span>}
            </>
          }
        />
        <StatCard
          label={t("summary.mostActive")}
          value={top?.agent_name ?? "—"}
          note={top ? t("runCount", { count: top.runs }) : undefined}
        />
      </div>
      <p style={ps.muted}>
        {t("estimateNote")} {t("smallSampleHint", { min })}
      </p>
      <div style={ps.charts}>
        <CostBars
          title={t("costByAgent")}
          bars={report.cost_by_agent.map((a) => ({
            key: a.agent_id ?? "deleted",
            label: a.agent_name ?? t("deletedAgents"),
            cost_usd: a.cost_usd,
          }))}
        />
        <CostBars
          title={t("costByModel")}
          bars={report.cost_by_model.map((m) => ({
            key: `${m.provider}/${m.model}`,
            label: modelName(m, t("unknownModel")),
            cost_usd: m.cost_usd,
          }))}
        />
      </div>
      <AgentTable rows={report.agents} minDecided={min} period={period} />
    </>
  );
}
