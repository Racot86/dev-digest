/* TrendChart — recall / precision / citation per done run, on recharts. Series are split per dataset
   version (AC-54) and a ReferenceLine marks every dataset change. */
"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { EvalTrendPoint } from "@devdigest/shared";
import { formatCost } from "@/lib/cost";
import { fmtPct, seriesKey, splitSeriesByDataset, TREND_METRICS, type TrendRow } from "../helpers";

const COLOR = { recall: "#3b82f6", precision: "#10b981", grounding_pass_rate: "#f59e0b" } as const;
const LABEL = { recall: "recall", precision: "precision", grounding_pass_rate: "grounding" } as const;

/** Tooltip body: model, prompt version, dataset version, cost, trials for the hovered run. */
export function TrendTooltipContent({ point }: { point: EvalTrendPoint }) {
  const t = useTranslations("eval.trend");
  return (
    <div style={{ background: "var(--bg-elevated)", border: "1px solid var(--border-strong)", borderRadius: 6, padding: 10, fontSize: 12 }}>
      {TREND_METRICS.map((m) => (
        <div key={m}>{t(LABEL[m])}: {fmtPct(point[m])}</div>
      ))}
      <div>{t("model")}: {point.model}</div>
      <div>{t("prompt")}: {point.prompt_version}</div>
      <div>{t("dataset")}: {point.dataset_version}</div>
      <div>{t("cost")}: {formatCost(point.cost_usd)}</div>
      <div>{t("trials")}: {point.trials}</div>
    </div>
  );
}

export function TrendChart({ trend, height = 260 }: { trend: EvalTrendPoint[]; height?: number }) {
  const t = useTranslations("eval.trend");
  const { rows, segments, markers } = useMemo(() => splitSeriesByDataset(trend), [trend]);
  if (trend.length === 0) return <p style={{ color: "var(--text-muted)" }}>{t("empty")}</p>;
  return (
    <figure style={{ margin: 0 }} aria-label={t("chartLabel")}>
      <div style={{ width: "100%", height }}>
        <ResponsiveContainer>
          <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis dataKey="idx" type="number" domain={[-0.5, rows.length - 0.5]} tickFormatter={(i: number) => String(i + 1)} allowDecimals={false} />
            <YAxis domain={[0, 1]} tickFormatter={(v: number) => fmtPct(v)} />
            <Tooltip content={({ payload }) => {
              const row = payload?.[0]?.payload as TrendRow | undefined;
              return row ? <TrendTooltipContent point={row.point} /> : null;
            }} />
            <Legend formatter={(v: string) => v} />
            {markers.map((m) => (
              <ReferenceLine key={m.x} x={m.x} stroke="var(--text-muted)" strokeDasharray="4 3" label={{ value: t("datasetChanged"), fontSize: 10, position: "top" }} />
            ))}
            {Array.from({ length: segments }, (_, seg) =>
              TREND_METRICS.map((m) => (
                <Line
                  key={seriesKey(m, seg)}
                  dataKey={seriesKey(m, seg)}
                  name={seg === 0 ? t(LABEL[m]) : ""}
                  legendType={seg === 0 ? "line" : "none"}
                  stroke={COLOR[m]}
                  dot
                  connectNulls={false}
                  isAnimationActive={false}
                />
              )),
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {markers.length > 0 ? (
        <figcaption style={{ fontSize: 12, color: "var(--text-muted)" }}>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {markers.map((m) => (
              <li key={m.x}>{t("markerList", { run: m.runNumber, from: m.from, to: m.to })}</li>
            ))}
          </ul>
        </figcaption>
      ) : null}
    </figure>
  );
}
