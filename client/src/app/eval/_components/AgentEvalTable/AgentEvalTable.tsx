/* AgentEvalTable — one card row per agent from `latest_done` (never the latest status): chip, name + model,
   last run line, recall sparkline, three coloured metrics, chevron. */
"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { EvalDashboardAgent } from "@devdigest/shared";
import { METRIC_COLOR, RunStatusBadge, Sparkline, runVersion } from "@/components/eval";
import { fmtDate, fmtPct, passRatio } from "../helpers";

const row: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 16, padding: "12px 16px", marginBottom: 8,
  background: "var(--bg-elevated)", border: "1px solid var(--border)", borderRadius: 10, color: "inherit", textDecoration: "none",
};
const chip: React.CSSProperties = {
  width: 34, height: 34, borderRadius: 8, background: "var(--accent-bg)", color: "var(--accent-text)",
  display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
};

function Rate({ label, value, color }: { label: string; value: number | null | undefined; color: string }) {
  return (
    <div style={{ textAlign: "center", minWidth: 48 }}>
      <div style={{ fontSize: 9, letterSpacing: "0.08em", color: "var(--text-muted)" }}>{label}</div>
      <div className="tnum" style={{ fontSize: 18, fontWeight: 700, color }}>{fmtPct(value)}</div>
    </div>
  );
}

export function AgentEvalTable({ agents }: { agents: EvalDashboardAgent[] }) {
  const t = useTranslations("eval.dashboardPage");
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {agents.map((a) => {
        const done = a.latest_done;
        const m = done?.metrics;
        const latest = a.latest_run;
        const showStatus = latest && latest.status !== "done";
        return (
          <li key={a.agent_id}>
            <Link href={`/eval/${a.agent_id}`} style={row} aria-label={t("openAgent", { name: a.name })}>
              <span style={chip} aria-hidden="true"><Icon.Cpu size={16} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, display: "flex", alignItems: "center", gap: 8 }}>
                  {a.name}
                  <span className="mono" style={{ fontSize: 10, color: "var(--text-muted)", background: "var(--bg-hover)", borderRadius: 4, padding: "1px 6px", fontWeight: 400 }}>{a.model}</span>
                </div>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {done ? (
                    <span title={done.prompt_version}>
                      {t("lastRun", { version: runVersion(done), date: fmtDate(done.started_at), pass: passRatio(m) })}
                    </span>
                  ) : (
                    t("noFinishedRun")
                  )}
                  {" · "}{t("cases", { count: a.cases_active })}
                </div>
                {showStatus ? (
                  <div style={{ fontSize: 12, marginTop: 4 }}>
                    {t("latestStatus")}: <RunStatusBadge run={latest} />
                  </div>
                ) : null}
              </div>
              <Sparkline values={a.sparkline.map((p) => p.recall)} color={METRIC_COLOR.recall} width={90} label={t("sparkline")} />
              <Rate label={t("recall")} value={m?.recall} color={METRIC_COLOR.recall} />
              <Rate label={t("precision")} value={m?.precision} color={METRIC_COLOR.precision} />
              <Rate label={t("cite")} value={m?.grounding_pass_rate} color={METRIC_COLOR.grounding_pass_rate} />
              <Icon.ChevronRight size={16} style={{ color: "var(--text-muted)" }} />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
