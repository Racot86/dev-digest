/* StatsTab — one agent's runs, cost, duration and accept rate over a period (read-only). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { PeriodSelector, usePeriodParams } from "@/components/performance";
import { useAgentStats } from "@/lib/hooks/performance";
import { StatsContent } from "./StatsContent";

export function StatsTab({ agentId }: { agentId: string }) {
  const t = useTranslations("agentPerformance");
  const [period, setPeriod] = usePeriodParams();
  const stats = useAgentStats(agentId, period);

  let body: React.ReactNode;
  if (stats.isError) {
    body = <ErrorState title={t("stats.loadError")} onRetry={() => stats.refetch()} />;
  } else if (!stats.data) {
    body = (
      <div aria-busy="true">
        <span className="sr-only" role="status">{t("loading")}</span>
        <Skeleton height={96} />
      </div>
    );
  } else if (stats.data.runs === 0) {
    const running = stats.data.in_progress_runs;
    body = (
      <EmptyState
        icon="BarChart"
        title={t("stats.emptyTitle")}
        body={running > 0 ? t("inProgress", { count: running }) : t("stats.emptyBody")}
      />
    );
  } else {
    body = <StatsContent stats={stats.data} />;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <PeriodSelector value={period} onChange={setPeriod} />
      {body}
    </div>
  );
}
