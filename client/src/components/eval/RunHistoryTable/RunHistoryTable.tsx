/* RunHistoryTable — light run rows; named checkboxes; Compare only at exactly 2; row click opens the drawer. */
"use client";

import { useTranslations } from "next-intl";
import { Button, Checkbox } from "@devdigest/ui";
import type { EvalRun } from "@devdigest/shared";
import { formatCost } from "@/lib/cost";
import { fmtPct, fmtDate } from "../helpers";
import { PromptVersionLabel } from "../PromptVersionLabel";
import { RunStatusBadge } from "../RunStatusBadge";

const COLS = ["ranAt", "model", "version", "dataset", "recall", "precision", "citation", "pass", "cost", "status"] as const;
const cell: React.CSSProperties = { padding: "10px 12px", textAlign: "left", fontSize: 13, whiteSpace: "nowrap" };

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
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
        <h3 style={{ margin: 0, fontSize: 13, letterSpacing: "0.06em" }}>{t("title")}</h3>
        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("selected", { count: selected.length })}</span>
        <span style={{ flex: 1 }} />
        <Button kind="primary" size="sm" disabled={selected.length !== 2} onClick={onCompare}>
          {t("compare")}
        </Button>
      </div>
      {runs.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>{t("empty")}</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", border: "1px solid var(--border)" }}>
          <thead>
            <tr>
              <th style={cell} />
              {COLS.map((c) => (
                <th key={c} scope="col" style={{ ...cell, fontSize: 11, color: "var(--text-muted)" }}>
                  {t(`columns.${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => {
              const label = `${r.prompt_version} · ${r.started_at}`;
              const m = r.metrics;
              return (
                <tr key={r.id} onClick={() => onOpen(r.id)} style={{ cursor: "pointer", borderTop: "1px solid var(--border)" }}>
                  <td style={cell} onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={selected.includes(r.id)}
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
                  <td style={cell} className="mono">{r.model}</td>
                  <td style={cell}><PromptVersionLabel version={r.prompt_version} /></td>
                  <td style={cell} className="mono">{r.dataset_version}</td>
                  <td style={cell} className="tnum">{fmtPct(m?.recall)}</td>
                  <td style={cell} className="tnum">{fmtPct(m?.precision)}</td>
                  <td style={cell} className="tnum">{fmtPct(m?.grounding_pass_rate)}</td>
                  <td style={cell} className="tnum">{m ? `${m.cases_passed}/${m.cases_total}` : "—"}</td>
                  <td style={cell} className="tnum">{formatCost(r.cost_usd)}</td>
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
