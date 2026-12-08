/* MetricsStrip — recall / precision / citation accuracy with deltas and counts beside every rate. */
"use client";

import { useTranslations } from "next-intl";
import type { EvalRun } from "@devdigest/shared";
import { fmtDeltaPts, fmtPct, kpiDelta, type RateKey } from "../helpers";

const CARDS: { key: RateKey; label: "recall" | "precision" | "grounding" }[] = [
  { key: "recall", label: "recall" },
  { key: "precision", label: "precision" },
  { key: "grounding_pass_rate", label: "grounding" },
];

const card: React.CSSProperties = {
  flex: 1, minWidth: 180, padding: 16, background: "var(--bg-surface)",
  border: "1px solid var(--border)", borderRadius: 8,
};

export function MetricsStrip({
  latest,
  previousSameDataset,
}: {
  latest: EvalRun | null;
  previousSameDataset?: EvalRun | null;
}) {
  const t = useTranslations("eval.metricsStrip");
  if (!latest?.metrics) {
    return <div style={{ ...card, color: "var(--text-muted)" }}>{t("noData")}</div>;
  }
  const m = latest.metrics;
  const deltas = kpiDelta(latest, previousSameDataset);
  const scored = m.cases_total - m.cases_errored;
  const counts: Record<RateKey, string[]> = {
    recall: [t("scored", { count: scored }), t("errored", { count: m.cases_errored }), t("tp", { count: m.true_positives })],
    precision: [t("tp", { count: m.true_positives }), t("fp", { count: m.false_positives }), t("unlabelled", { count: m.unlabelled_findings })],
    grounding_pass_rate: [t("scored", { count: scored }), t("errored", { count: m.cases_errored })],
  };
  return (
    <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
      {CARDS.map(({ key, label }) => {
        const d = deltas[key];
        return (
          <div key={key} style={card} data-testid={`metric-${key}`}>
            <div style={{ fontSize: 11, letterSpacing: "0.06em", color: "var(--text-muted)" }}>
              {key === "precision" ? (
                <span tabIndex={0} title={t("precisionTooltip")} aria-label={`${t("precision")}. ${t("precisionTooltipAria")}`}>
                  {t("precision")} ⓘ
                </span>
              ) : (
                t(label)
              )}
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 6 }}>
              <span className="tnum" style={{ fontSize: 30, fontWeight: 700 }}>{fmtPct(m[key])}</span>
              <span
                className="tnum"
                title={d == null ? t("noPrevious") : undefined}
                style={{ fontSize: 12, color: d == null ? "var(--text-muted)" : d < 0 ? "var(--crit)" : "var(--ok)" }}
              >
                {fmtDeltaPts(d)}
              </span>
            </div>
            <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-secondary)" }}>{counts[key].join(" · ")}</div>
          </div>
        );
      })}
    </div>
  );
}
