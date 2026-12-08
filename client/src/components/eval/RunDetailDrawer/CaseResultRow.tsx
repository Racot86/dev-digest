/* CaseResultRow — one case's outcome inside the run-detail drawer. */
"use client";

import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import type { EvalRunResult } from "@devdigest/shared";
import { formatCost } from "@/lib/cost";

const loc = (f: { file: string; start_line: number; end_line: number }) => `${f.file}:${f.start_line}-${f.end_line}`;

export function CaseResultRow({ result: r }: { result: EvalRunResult }) {
  const t = useTranslations("eval.drawer");
  const outcome = r.errored ? "errored" : r.passed ? "passed" : "failed";
  const color = outcome === "passed" ? "var(--ok)" : outcome === "failed" ? "var(--warn)" : "var(--crit)";
  const bg = outcome === "passed" ? "var(--ok-bg)" : outcome === "failed" ? "var(--warn-bg)" : "var(--crit-bg)";
  return (
    <li style={{ listStyle: "none", padding: 12, border: "1px solid var(--border)", borderRadius: 8, marginBottom: 8 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <strong>{r.case_snapshot.name}</strong>
        <Badge color={color} bg={bg}>{t(outcome)}</Badge>
        {r.case_deleted ? <Badge>{t("caseDeleted")}</Badge> : null}
        <span style={{ flex: 1 }} />
        <span className="tnum" style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("cost", { cost: formatCost(r.cost_usd) })}</span>
      </div>
      {r.errored ? <p style={{ margin: "6px 0 0", color: "var(--crit)", fontSize: 13 }}>{t("reason", { reason: r.error ?? "—" })}</p> : null}
      {!r.errored ? (
        <div style={{ marginTop: 8, fontSize: 13 }}>
          <div style={{ color: "var(--text-secondary)" }}>
            {t("kept")} ({r.kept_findings.length})
            {r.kept_findings.length === 0 ? ` · ${t("noFindings")}` : null}
          </div>
          <ul style={{ margin: "4px 0", padding: 0 }}>
            {r.kept_findings.map((f) => (
              <li key={f.id} style={{ listStyle: "none" }}>
                {r.matched_finding_ids.includes(f.id) ? `${t("matched")}: ` : ""}{f.title} <span className="mono">{loc(f)}</span>
              </li>
            ))}
          </ul>
          {r.dropped_findings.length > 0 ? (
            <>
              <div style={{ color: "var(--text-secondary)" }}>{t("dropped")} ({r.dropped_findings.length})</div>
              <ul style={{ margin: "4px 0", padding: 0 }}>
                {r.dropped_findings.map((d) => (
                  <li key={d.finding.id} style={{ listStyle: "none" }}>
                    {d.finding.title} <span className="mono">{loc(d.finding)}</span> · {t("droppedReason", { reason: d.reason })}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <div style={{ color: "var(--text-muted)", fontSize: 12 }}>
            {t("duplicates", { count: r.duplicate_count })} · {t("unlabelled", { count: r.unlabelled_count })}
          </div>
        </div>
      ) : null}
    </li>
  );
}
