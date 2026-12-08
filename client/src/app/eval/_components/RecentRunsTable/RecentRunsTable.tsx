/* RecentRunsTable — the latest runs across all agents, with statuses and failure reasons. */
"use client";

import { useTranslations } from "next-intl";
import type { EvalRun } from "@devdigest/shared";
import { PromptVersionLabel, RunStatusBadge } from "@/components/eval";
import { fmtDate, fmtPct, passRatio } from "../helpers";

const cell: React.CSSProperties = { padding: "8px 12px", textAlign: "left", fontSize: 13 };

export function RecentRunsTable({ runs, onOpen }: { runs: EvalRun[]; onOpen?: (runId: string) => void }) {
  const t = useTranslations("eval.dashboardPage");
  const h = useTranslations("eval.history.columns");
  const d = useTranslations("eval.dashboard");
  if (runs.length === 0) return <p style={{ color: "var(--text-muted)" }}>{d("noRuns")}</p>;
  return (
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr style={{ color: "var(--text-muted)", fontSize: 11 }}>
          <th style={cell}>{t("agentColumn")}</th>
          <th style={cell}>{h("ranAt")}</th>
          <th style={cell}>{h("model")}</th>
          <th style={cell}>{h("version")}</th>
          <th style={cell}>{h("recall")}</th>
          <th style={cell}>{h("precision")}</th>
          <th style={cell}>{h("citation")}</th>
          <th style={cell}>{h("pass")}</th>
          <th style={cell}>{h("status")}</th>
        </tr>
      </thead>
      <tbody>
        {runs.map((r) => (
          <tr
            key={r.id}
            onClick={onOpen ? () => onOpen(r.id) : undefined}
            style={{ borderTop: "1px solid var(--border)", cursor: onOpen ? "pointer" : undefined }}
          >
            <td style={{ ...cell, fontWeight: 600 }}>{r.agent_name}</td>
            <td className="mono" style={cell}>{fmtDate(r.started_at)}</td>
            <td className="mono" style={cell}>{r.model}</td>
            <td style={cell}><PromptVersionLabel version={r.prompt_version} /></td>
            <td className="tnum" style={cell}>{fmtPct(r.metrics?.recall)}</td>
            <td className="tnum" style={cell}>{fmtPct(r.metrics?.precision)}</td>
            <td className="tnum" style={cell}>{fmtPct(r.metrics?.grounding_pass_rate)}</td>
            <td className="tnum" style={cell}>{passRatio(r.metrics)}</td>
            <td style={cell}><RunStatusBadge run={r} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
