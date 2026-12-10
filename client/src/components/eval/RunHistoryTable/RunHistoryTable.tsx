/* RunHistoryTable — card with run rows: named checkboxes, vN version, metric bars; Compare only at exactly 2;
   row click opens the drawer. Model and dataset stay visible as secondary text. */
"use client";

import { useTranslations } from "next-intl";
import { Button, Checkbox, Icon } from "@devdigest/ui";
import type { EvalRun } from "@devdigest/shared";
import { formatCost } from "@/lib/cost";
import { METRIC_COLOR } from "../constants";
import { fmtDate, runVersion } from "../helpers";
import { MetricBar } from "../MetricBar";
import { PromptVersionLabel } from "../PromptVersionLabel";
import { RunStatusBadge } from "../RunStatusBadge";

const COLS = ["ranAt", "version", "model", "dataset", "recall", "precision", "citation", "pass", "cost", "status"] as const;
const cell: React.CSSProperties = { padding: "10px 12px", textAlign: "left", fontSize: 13, whiteSpace: "nowrap" };
const secondary: React.CSSProperties = { fontSize: 11, color: "var(--text-muted)" };

export function RunHistoryTable({
  runs,
  selected,
  onToggle,
  onCompare,
  onOpen,
  hasMore,
  onLoadMore,
}: {
  runs: EvalRun[];
  selected: string[];
  onToggle: (runId: string) => void;
  onCompare: () => void;
  onOpen: (runId: string) => void;
  hasMore?: boolean;
  onLoadMore?: () => void;
}) {
  const t = useTranslations("eval.history");
  return (
    <section>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <Icon.History size={13} style={{ color: "var(--text-muted)" }} />
        <h3 style={{ margin: 0, fontSize: 11, fontWeight: 500, letterSpacing: "0.06em", color: "var(--text-muted)", textTransform: "uppercase" }}>{t("title")}</h3>
        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("selected", { count: selected.length })}</span>
        <span style={{ flex: 1 }} />
        <Button kind="primary" size="sm" disabled={selected.length !== 2} onClick={onCompare}>
          {t("compare")}
        </Button>
      </div>
      {runs.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>{t("empty")}</p>
      ) : (
        <div style={{ overflowX: "auto", background: "var(--bg-elevated)", border: "1px solid var(--border)", borderRadius: 10 }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: "var(--bg-surface)" }}>
                <th style={cell} />
                {COLS.map((c) => (
                  <th key={c} scope="col" style={{ ...cell, fontSize: 10, fontWeight: 500, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--text-muted)" }}>
                    {t(`columns.${c}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {runs.map((r, i) => {
                const label = `${r.prompt_version} · ${r.started_at}`;
                const m = r.metrics;
                const isSel = selected.includes(r.id);
                return (
                  <tr
                    key={r.id}
                    onClick={() => onOpen(r.id)}
                    style={{ cursor: "pointer", borderTop: i === 0 ? undefined : "1px solid var(--border)", background: isSel ? "var(--bg-hover)" : undefined }}
                  >
                    <td style={cell} onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={isSel}
                        onChange={() => onToggle(r.id)}
                        label={<span className="sr-only">{t("selectRun", { label })}</span>}
                      />
                    </td>
                    <td style={cell}>
                      <button
                        type="button"
                        aria-label={t("openRun", { label })}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpen(r.id);
                        }}
                        className="mono"
                        style={{ background: "none", border: 0, color: "inherit", cursor: "pointer", padding: 0 }}
                      >
                        {fmtDate(r.started_at)}
                      </button>
                    </td>
                    <td style={cell}><PromptVersionLabel version={r.prompt_version} label={runVersion(r)} /></td>
                    <td style={{ ...cell, ...secondary }} className="mono">{r.model}</td>
                    <td style={{ ...cell, ...secondary }} className="mono">{r.dataset_version}</td>
                    <td style={cell}><MetricBar value={m?.recall} color={METRIC_COLOR.recall} /></td>
                    <td style={cell}><MetricBar value={m?.precision} color={METRIC_COLOR.precision} /></td>
                    <td style={cell}><MetricBar value={m?.grounding_pass_rate} color={METRIC_COLOR.grounding_pass_rate} /></td>
                    <td style={{ ...cell, fontWeight: 600 }} className="tnum">{m ? `${m.cases_passed}/${m.cases_total}` : "—"}</td>
                    <td style={{ ...cell, color: "var(--text-secondary)" }} className="mono tnum">{formatCost(r.cost_usd)}</td>
                    <td style={cell}><RunStatusBadge run={r} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {hasMore ? (
        <div style={{ marginTop: 8 }}>
          <Button kind="ghost" size="sm" onClick={onLoadMore}>{t("loadMore")}</Button>
        </div>
      ) : null}
    </section>
  );
}
