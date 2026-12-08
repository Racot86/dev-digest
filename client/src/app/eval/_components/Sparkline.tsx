/* Sparkline — tiny recall trend line (null points are skipped). */
import { useTranslations } from "next-intl";

export function Sparkline({ values, width = 90, height = 28 }: { values: (number | null)[]; width?: number; height?: number }) {
  const t = useTranslations("eval.dashboardPage");
  const pts = values.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v != null);
  if (pts.length < 2) return <span style={{ width, height, display: "inline-block" }} aria-hidden="true" />;
  const last = Math.max(values.length - 1, 1);
  const points = pts.map((p) => `${(p.i / last) * width},${height - 2 - p.v * (height - 4)}`).join(" ");
  return (
    <svg width={width} height={height} role="img" aria-label={t("sparkline")}>
      <polyline points={points} fill="none" stroke="var(--accent)" strokeWidth={1.5} />
    </svg>
  );
}
