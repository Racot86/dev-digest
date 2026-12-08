/* AgentEvalTable — one row per agent from `latest_done` (never the latest status) + sparkline. */
"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import type { EvalDashboardAgent } from "@devdigest/shared";
import { RunStatusBadge, PromptVersionLabel } from "@/components/eval";
import { fmtDate, fmtPct, passRatio } from "../helpers";
import { Sparkline } from "../Sparkline";

const row: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 16, padding: "12px 16px", marginBottom: 8,
  background: "var(--bg-surface)", border: "1px solid var(--border)", borderRadius: 8, color: "inherit", textDecoration: "none",
};

function Rate({ label, value }: { label: string; value: number | null | undefined }) {
  return (
    <div style={{ textAlign: "right", minWidth: 56 }}>
      <div style={{ fontSize: 10, letterSpacing: "0.06em", color: "var(--text-muted)" }}>{label}</div>
      <div className="tnum" style={{ fontSize: 18, fontWeight: 700 }}>{fmtPct(value)}</div>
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
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>
                  {a.name} <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>{a.model}</span>
                </div>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {done ? (
                    <>
                      {t("lastRun", { version: done.prompt_version, date: fmtDate(done.started_at), pass: passRatio(m) })}
                      {" "}<PromptVersionLabel version={done.prompt_version} />
                    </>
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
              <Sparkline values={a.sparkline.map((p) => p.recall)} />
              <Rate label={t("recall")} value={m?.recall} />
              <Rate label={t("precision")} value={m?.precision} />
              <Rate label={t("cite")} value={m?.grounding_pass_rate} />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
