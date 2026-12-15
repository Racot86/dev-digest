/* TrendChart — recall / precision / citation per done run, on recharts, inside a card. Series are split per
   dataset version (AC-54) and a ReferenceLine marks every dataset change. */
"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Icon } from "@devdigest/ui";
import type { EvalTrendPoint } from "@devdigest/shared";
import { formatCost } from "@/lib/cost";
import { METRIC_COLOR } from "../constants";
import { fmtPct, seriesKey, splitSeriesByDataset, trendDomain, TREND_METRICS, type TrendRow } from "../helpers";

const LABEL = { recall: "recall", precision: "precision", grounding_pass_rate: "grounding" } as const;

const card: React.CSSProperties = {
  margin: 0, padding: "14px 16px", background: "var(--bg-elevated)", border: "1px solid var(--border)", borderRadius: 10,
};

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

function Legend() {
  const t = useTranslations("eval.trend");
  return (
    <ul style={{ display: "flex", gap: 14, margin: 0, padding: 0, listStyle: "none", fontSize: 11, color: "var(--text-secondary)" }}>
      {TREND_METRICS.map((m) => (
        <li key={m} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span aria-hidden="true" style={{ width: 12, height: 2, background: METRIC_COLOR[m], display: "inline-block" }} />
          {t(LABEL[m])}
        </li>
      ))}
    </ul>
  );
}

export function TrendChart({ trend, height = 220 }: { trend: EvalTrendPoint[]; height?: number }) {
  const t = useTranslations("eval.trend");
  const { rows, segments, markers } = useMemo(() => splitSeriesByDataset(trend), [trend]);
  const domain = useMemo(() => trendDomain(trend), [trend]);
  // The last row of each dataset segment gets the end dot.
  const segmentEnd = useMemo(() => {
    const end = new Map<number, number>();
    rows.forEach((r) => end.set(r.segment, r.idx));
    return end;
  }, [rows]);
  if (trend.length === 0) return <p style={{ color: "var(--text-muted)" }}>{t("empty")}</p>;
  return (
    <figure style={card} aria-label={t("chartLabel")}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <h3 style={{ margin: 0, display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, letterSpacing: "0.06em", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 500 }}>
          <Icon.TrendingUp size={13} />
          {t("title")}
        </h3>
        <Legend />
      </div>
      <div style={{ width: "100%", height, marginTop: 8 }}>
        <ResponsiveContainer>
          <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
            <CartesianGrid stroke="var(--border)" strokeOpacity={0.6} vertical={false} />
            <XAxis dataKey="idx" type="number" domain={[-0.5, rows.length - 0.5]} hide />
            <YAxis
              domain={domain}
              tickFormatter={(v: number) => v.toFixed(1)}
              tickCount={Math.round((domain[1] - domain[0]) * 10) + 1}
              axisLine={false}
              tickLine={false}
              width={32}
              tick={{ fontSize: 10, fill: "var(--text-muted)" }}
            />
            <Tooltip content={({ payload }) => {
              const row = payload?.[0]?.payload as TrendRow | undefined;
              return row ? <TrendTooltipContent point={row.point} /> : null;
            }} />
            {markers.map((m) => (
              <ReferenceLine key={m.x} x={m.x} stroke="var(--text-muted)" strokeDasharray="4 3" label={{ value: t("datasetChanged"), fontSize: 10, position: "top", fill: "var(--text-muted)" }} />
            ))}
            {Array.from({ length: segments }, (_, seg) =>
              TREND_METRICS.map((m) => (
                <Line
                  key={seriesKey(m, seg)}
                  dataKey={seriesKey(m, seg)}
                  name={t(LABEL[m])}
                  type="monotone"
                  stroke={METRIC_COLOR[m]}
                  strokeWidth={1.75}
                  dot={(p: { cx?: number; cy?: number; payload?: TrendRow; index?: number }) => {
                    const k = `${m}-${seg}-${p.index}`;
                    return p.payload && segmentEnd.get(seg) === p.payload.idx && p.cx != null && p.cy != null ? (
                      <circle key={k} cx={p.cx} cy={p.cy} r={3} fill={METRIC_COLOR[m]} />
                    ) : (
                      <g key={k} />
                    );
                  }}
                  activeDot={{ r: 4 }}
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
