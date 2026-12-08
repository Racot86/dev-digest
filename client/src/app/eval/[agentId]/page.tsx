/* /eval/[agentId] — per-agent eval page: KPI cards with deltas, trend chart, run history, compare. */
"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { MetricsStrip, RunHistorySection, RunStatusBadge, TrendChart, useRunControl } from "@/components/eval";
import { useAgent } from "@/lib/hooks/agents";
import { useEvalAgentSummary, useEvalCases, useEvalRuns } from "@/lib/hooks/eval";

export default function AgentEvalPage() {
  const { agentId } = useParams<{ agentId: string }>();
  const t = useTranslations("eval.agentPage");
  const p = useTranslations("eval.page");
  const e = useTranslations("eval.evalsTab");
  const m = useTranslations("eval.metricsStrip");
  const agent = useAgent(agentId);
  const summary = useEvalAgentSummary(agentId);
  const cases = useEvalCases(agentId);
  const runs = useEvalRuns(agentId);
  const control = useRunControl(agentId, runs.data?.items);
  const activeCount = (cases.data ?? []).filter((c) => c.status === "active").length;
  const name = agent.data?.name ?? t("fallbackName");
  const crumb = [
    { label: p("crumbSkillsLab") },
    { label: p("crumbEvalDashboard"), href: "/eval" },
    { label: name },
  ];
  const s = summary.data;

  if (agent.isError || summary.isError) {
    return (
      <AppShell crumb={crumb}>
        <ErrorState fullScreen title={t("error")} onRetry={() => { agent.refetch(); summary.refetch(); }} />
      </AppShell>
    );
  }

  return (
    <AppShell crumb={crumb}>
      <div style={{ padding: 28, maxWidth: 1100, display: "flex", flexDirection: "column", gap: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>{t("title", { name })}</h1>
          {control.current ? <RunStatusBadge run={control.current} /> : null}
          <span style={{ flex: 1 }} />
          <Link href={`/agents/${agentId}?tab=evals`} style={{ fontSize: 13 }}>{t("configure")}</Link>
          <Button kind="primary" size="sm" icon="Play" disabled={control.busy || activeCount === 0} onClick={control.run}>
            {control.busy ? t("running") : t("runEval", { count: activeCount })}
          </Button>
        </div>
        {activeCount === 0 && cases.data ? <p style={{ margin: 0, color: "var(--text-muted)", fontSize: 13 }}>{e("runAllHint")}</p> : null}
        {control.error ? <p role="alert" style={{ margin: 0, color: "var(--crit)" }}>{control.error}</p> : null}

        {summary.isLoading ? (
          <Skeleton height={96} />
        ) : (
          <>
            <MetricsStrip latest={s?.latest_done ?? null} previousSameDataset={s?.previous_same_dataset_done ?? null} />
            {s?.latest_done && !s.previous_same_dataset_done ? (
              <p style={{ margin: 0, fontSize: 12, color: "var(--text-muted)" }}>{m("noPrevious")}</p>
            ) : null}
            <TrendChart trend={s?.trend ?? []} />
          </>
        )}
        <RunHistorySection runs={runs.data?.items ?? []} />
      </div>
    </AppShell>
  );
}
