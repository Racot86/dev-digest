/* /eval — Eval Dashboard: every agent's latest finished metrics + recent runs across agents. */
"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ErrorState, Icon, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { RunDetailDrawer } from "@/components/eval";
import { useEvalDashboard } from "@/lib/hooks/eval";
import { AgentEvalTable } from "./_components/AgentEvalTable";
import { EmptyEvalState } from "./_components/EmptyEvalState";
import { RecentRunsTable } from "./_components/RecentRunsTable";

const heading: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 500, letterSpacing: "0.06em",
  color: "var(--text-muted)", margin: "24px 0 10px",
};

export default function EvalDashboardPage() {
  const t = useTranslations("eval.dashboardPage");
  const d = useTranslations("eval.dashboard");
  const p = useTranslations("eval.page");
  const { data, isLoading, isError, refetch } = useEvalDashboard();
  const [openId, setOpenId] = useState<string | null>(null);
  const crumb = [{ label: p("crumbSkillsLab") }, { label: p("crumbEvalDashboard") }];
  const empty = !!data && data.agents.length === 0 && data.recent_runs.length === 0;

  return (
    <AppShell crumb={crumb}>
      <div style={{ padding: 28, maxWidth: 1100 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>{d("defaultTitle")}</h1>
        <p style={{ color: "var(--text-muted)", margin: "4px 0 0" }}>{t("subtitle")}</p>
        {isLoading ? (
          <div style={{ marginTop: 24, display: "flex", flexDirection: "column", gap: 12 }} aria-busy="true">
            <Skeleton height={64} />
            <Skeleton height={64} />
          </div>
        ) : null}
        {isError ? <ErrorState title={t("error")} onRetry={() => refetch()} /> : null}
        {empty ? (
          <div style={{ marginTop: 24 }}><EmptyEvalState /></div>
        ) : data ? (
          <>
            <h2 style={heading}><Icon.Cpu size={13} />{t("agents")}</h2>
            <AgentEvalTable agents={data.agents} />
            <h2 style={heading}><Icon.History size={13} />{t("recentHeading")}</h2>
            <RecentRunsTable runs={data.recent_runs} onOpen={setOpenId} />
          </>
        ) : null}
        {openId ? <RunDetailDrawer runId={openId} onClose={() => setOpenId(null)} /> : null}
      </div>
    </AppShell>
  );
}
