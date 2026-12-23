/* AgentPerformanceView — /agent-performance: period, summary cards, cost breakdown, agent table. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { PeriodSelector, usePeriodParams } from "@/components/performance";
import { useAgentPerformance } from "@/lib/hooks/performance";
import { Dashboard } from "./Dashboard";
import { s } from "./styles";

export function AgentPerformanceView() {
  const t = useTranslations("agentPerformance");
  const [period, setPeriod] = usePeriodParams();
  const report = useAgentPerformance(period);

  let body: React.ReactNode;
  if (report.isError) {
    body = <ErrorState title={t("loadError")} onRetry={() => report.refetch()} />;
  } else if (!report.data) {
    body = (
      <div aria-busy="true">
        <span className="sr-only" role="status">{t("loading")}</span>
        <Skeleton height={96} />
        <Skeleton height={220} style={{ marginTop: 12 }} />
      </div>
    );
  } else if (report.data.summary.runs === 0) {
    const running = report.data.in_progress_runs;
    body = (
      <EmptyState
        icon="BarChart"
        title={t("empty.title")}
        body={running > 0 ? t("inProgress", { count: running }) : t("empty.body")}
      />
    );
  } else {
    body = <Dashboard report={report.data} period={period} />;
  }

  return (
    <AppShell crumb={[{ label: t("crumbSkillsLab") }, { label: t("title") }]}>
      <div style={s.page}>
        <div>
          <h1 style={s.title}>{t("title")}</h1>
          <p style={s.subtitle}>{t("subtitle")}</p>
        </div>
        <PeriodSelector value={period} onChange={setPeriod} />
        {body}
      </div>
    </AppShell>
  );
}
