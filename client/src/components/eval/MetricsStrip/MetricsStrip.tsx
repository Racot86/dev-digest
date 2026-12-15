/* MetricsStrip — recall / precision / citation accuracy (+ optional traces passed) with deltas, sparklines and counts. */
"use client";

import { useTranslations } from "next-intl";
import type { EvalRun, EvalTrendPoint } from "@devdigest/shared";
import { METRIC_COLOR } from "../constants";
import { deltaTone, fmtDeltaPts, kpiDelta, type RateKey } from "../helpers";
import { MetricCard } from "../MetricCard";

const CARDS: { key: RateKey; label: "recall" | "precision" | "grounding" }[] = [
  { key: "recall", label: "recall" },
  { key: "precision", label: "precision" },
  { key: "grounding_pass_rate", label: "grounding" },
];

const SPARK_POINTS = 10;
const grid: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12 };

export function MetricsStrip({
  latest,
  previousSameDataset,
  trend,
  showTraces = true,
}: {
  latest: EvalRun | null;
  previousSameDataset?: EvalRun | null;
  /** Optional trend; its last 10 points feed each card's sparkline. */
  trend?: EvalTrendPoint[];
  /** Fourth "TRACES PASSED passed/total" card (default on). */
  showTraces?: boolean;
}) {
  const t = useTranslations("eval.metricsStrip");
  if (!latest?.metrics) {
    return (
      <div style={{ padding: 16, background: "var(--bg-elevated)", border: "1px solid var(--border)", borderRadius: 10, color: "var(--text-muted)" }}>
        {t("noData")}
      </div>
    );
  }
  const m = latest.metrics;
  const deltas = kpiDelta(latest, previousSameDataset);
  const scored = m.cases_total - m.cases_errored;
  const counts: Record<RateKey, string[]> = {
    recall: [t("scored", { count: scored }), t("errored", { count: m.cases_errored }), t("tp", { count: m.true_positives })],
    precision: [t("tp", { count: m.true_positives }), t("fp", { count: m.false_positives }), t("unlabelled", { count: m.unlabelled_findings })],
    grounding_pass_rate: [t("scored", { count: scored }), t("errored", { count: m.cases_errored })],
  };
  const recent = trend?.slice(-SPARK_POINTS);
  return (
    <div style={grid}>
      {CARDS.map(({ key, label }) => {
        const d = deltas[key];
        return (
          <MetricCard
            key={key}
            testId={`metric-${key}`}
            label={
              key === "precision" ? (
                <span tabIndex={0} title={t("precisionTooltip")} aria-label={`${t("precision")}. ${t("precisionTooltipAria")}`}>
                  {t("precision")} ⓘ
                </span>
              ) : (
                t(label)
              )
            }
            value={m[key]}
            color={METRIC_COLOR[key]}
            deltaText={fmtDeltaPts(d)}
            deltaTone={deltaTone(d)}
            deltaTitle={d == null ? t("noPrevious") : undefined}
            spark={recent?.map((p) => p[key])}
            footnote={counts[key].join(" · ")}
          />
        );
      })}
      {showTraces ? (
        <MetricCard
          testId="metric-traces"
          label={t("traces")}
          big={<>{m.cases_passed}<span style={{ fontSize: 16, fontWeight: 500, opacity: 0.7 }}>/{m.cases_total}</span></>}
          color="var(--text-primary)"
        />
      ) : null}
    </div>
  );
}
