/* /eval/[agentId] — per-agent eval page: KPI cards with deltas, trend chart, run history, compare. */
"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import {
  kpiDelta, MetricsStrip, regressions, RunHistorySection, RunStatusBadge, runVersion, TrendChart, useRunControl,
} from "@/components/eval";
import { useAgent } from "@/lib/hooks/agents";
import { useEvalAgentSummary, useEvalCases, useEvalRuns } from "@/lib/hooks/eval";

export default function AgentEvalPage() {
  const { agentId } = useParams<{ agentId: string }>();
  const t = useTranslations("eval.agentPage");
  const p = useTranslations("eval.page");
  const e = useTranslations("eval.evalsTab");
  const m = useTranslations("eval.metricsStrip");
  const tr = useTranslations("eval.trend");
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

  const runItems = runs.data?.items ?? [];
  const drops = s?.latest_done ? regressions(kpiDelta(s.latest_done, s.previous_same_dataset_done)) : [];
  const versionLabel = s?.latest_done
    ? runVersion(s.latest_done)
    : "";

  return (
    <AppShell crumb={crumb}>
      <div style={{ padding: 28, maxWidth: 1100, display: "flex", flexDirection: "column", gap: 20 }}>
        <Link href="/eval" style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--text-secondary)", textDecoration: "none", width: "fit-content" }}>
          <Icon.ChevronLeft size={14} />{t("backAll")}
        </Link>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>{t("title", { name })}</h1>
              {agent.data?.model ? (
                <span className="mono" style={{ fontSize: 11, color: "var(--text-secondary)", background: "var(--bg-hover)", border: "1px solid var(--border)", borderRadius: 4, padding: "1px 7px" }}>
                  {agent.data.model}
                </span>
              ) : null}
              {control.current ? <RunStatusBadge run={control.current} /> : null}
            </div>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-muted)" }}>
              {t("subtitle", { runs: runItems.length, cases: activeCount })}
            </p>
          </div>
          <span style={{ flex: 1 }} />
          <Link href={`/agents/${agentId}?tab=evals`} style={{ fontSize: 13, alignSelf: "center" }}>{t("configure")}</Link>
          <Button kind="primary" size="sm" icon="Play" disabled={control.busy || activeCount === 0} onClick={control.run}>
            {control.busy ? t("running") : t("runEval", { count: activeCount })}
          </Button>
        </div>
        {activeCount === 0 && cases.data ? <p style={{ margin: 0, color: "var(--text-muted)", fontSize: 13 }}>{e("runAllHint")}</p> : null}
        {control.error ? <p role="alert" style={{ margin: 0, color: "var(--crit)" }}>{control.error}</p> : null}

        {drops.length > 0 ? (
          <div
            role="status"
            style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderRadius: 8, fontSize: 13, background: "var(--warn-bg)", border: "1px solid var(--warn)", color: "var(--text-primary)" }}
          >
            <Icon.AlertTriangle size={15} style={{ color: "var(--warn)", flexShrink: 0 }} />
            <span>
              <strong>{drops.map((d) => t("regressionDip", { metric: tr(d.key === "grounding_pass_rate" ? "grounding" : d.key), pts: d.pts })).join(", ")}</strong>{" "}
              {t("regressionTail", { version: versionLabel })}
            </span>
          </div>
        ) : null}

        {summary.isLoading ? (
          <Skeleton height={96} />
        ) : (
          <>
            <MetricsStrip
              latest={s?.latest_done ?? null}
              previousSameDataset={s?.previous_same_dataset_done ?? null}
              trend={s?.trend}
              showTraces={false}
            />
            {s?.latest_done && !s.previous_same_dataset_done ? (
              <p style={{ margin: 0, fontSize: 12, color: "var(--text-muted)" }}>{m("noPrevious")}</p>
            ) : null}
            <TrendChart trend={s?.trend ?? []} />
          </>
        )}
        <RunHistorySection runs={runItems} />
      </div>
    </AppShell>
  );
}
