/* RecentRunsTable — the latest runs across all agents in a card: agent, date, version, metric bars, pass, status. */
"use client";

import { useTranslations } from "next-intl";
import type { EvalRun } from "@devdigest/shared";
import { METRIC_COLOR, MetricBar, PromptVersionLabel, RunStatusBadge, runVersion } from "@/components/eval";
import { fmtDate, passRatio } from "../helpers";

const cell: React.CSSProperties = { padding: "9px 12px", textAlign: "left", fontSize: 13, whiteSpace: "nowrap" };

export function RecentRunsTable({ runs, onOpen }: { runs: EvalRun[]; onOpen?: (runId: string) => void }) {
  const t = useTranslations("eval.dashboardPage");
  const h = useTranslations("eval.history.columns");
  const d = useTranslations("eval.dashboard");
  if (runs.length === 0) return <p style={{ color: "var(--text-muted)" }}>{d("noRuns")}</p>;
  return (
    <div style={{ overflowX: "auto", background: "var(--bg-elevated)", border: "1px solid var(--border)", borderRadius: 10 }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ color: "var(--text-muted)", fontSize: 10, letterSpacing: "0.06em", textTransform: "uppercase", background: "var(--bg-surface)" }}>
            <th style={cell}>{t("agentColumn")}</th>
            <th style={cell}>{h("ranAt")}</th>
            <th style={cell}>{h("version")}</th>
            <th style={cell}>{h("recall")}</th>
            <th style={cell}>{h("precision")}</th>
            <th style={cell}>{h("citation")}</th>
            <th style={cell}>{h("pass")}</th>
            <th style={cell}>{h("status")}</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r, i) => (
            <tr
              key={r.id}
              onClick={onOpen ? () => onOpen(r.id) : undefined}
              style={{ borderTop: i === 0 ? undefined : "1px solid var(--border)", cursor: onOpen ? "pointer" : undefined }}
            >
              <td style={{ ...cell, fontWeight: 600 }} title={r.model}>{r.agent_name}</td>
              <td className="mono" style={{ ...cell, color: "var(--text-secondary)" }}>{fmtDate(r.started_at)}</td>
              <td style={cell}><PromptVersionLabel version={r.prompt_version} label={runVersion(r)} /></td>
              <td style={cell}><MetricBar value={r.metrics?.recall} color={METRIC_COLOR.recall} /></td>
              <td style={cell}><MetricBar value={r.metrics?.precision} color={METRIC_COLOR.precision} /></td>
              <td style={cell}><MetricBar value={r.metrics?.grounding_pass_rate} color={METRIC_COLOR.grounding_pass_rate} /></td>
              <td className="tnum" style={{ ...cell, fontWeight: 600 }}>{passRatio(r.metrics)}</td>
              <td style={cell}><RunStatusBadge run={r} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
