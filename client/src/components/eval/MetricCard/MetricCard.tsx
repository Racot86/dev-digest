/* MetricCard — KPI card: uppercase label, optional sparkline top-right, big coloured value, delta, footnote. */
import type { ReactNode } from "react";
import { Sparkline } from "../Sparkline";

const card: React.CSSProperties = {
  padding: "14px 16px", background: "var(--bg-elevated)", border: "1px solid var(--border)", borderRadius: 10, minWidth: 0,
};

export function MetricCard({
  label,
  value,
  big,
  color,
  deltaText,
  deltaTone,
  deltaTitle,
  spark,
  footnote,
  testId,
}: {
  label: ReactNode;
  /** Fraction 0..1 shown as a big percentage; ignored when `big` is given. */
  value?: number | null;
  /** Overrides the big value (e.g. "17/20"). */
  big?: ReactNode;
  color: string;
  deltaText?: string;
  deltaTone?: "up" | "down" | "flat" | "none";
  deltaTitle?: string;
  spark?: (number | null)[];
  footnote?: string;
  testId?: string;
}) {
  const tone = deltaTone ?? "none";
  const deltaColor = tone === "down" ? "var(--crit)" : tone === "up" ? "var(--ok)" : "var(--text-muted)";
  return (
    <div style={card} data-testid={testId}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
        <div style={{ fontSize: 11, letterSpacing: "0.06em", color: "var(--text-muted)", textTransform: "uppercase" }}>{label}</div>
        {spark ? <Sparkline values={spark} color={color} /> : null}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 4 }}>
        <span className="tnum" style={{ fontSize: 32, fontWeight: 700, color, lineHeight: 1.1 }}>
          {big ?? (value == null ? "—" : (
            <>{Math.round(value * 100)}<span style={{ fontSize: 16, fontWeight: 500, opacity: 0.8 }}>%</span></>
          ))}
        </span>
        {deltaText ? (
          <span className="tnum" title={deltaTitle} style={{ fontSize: 12, color: deltaColor }}>{deltaText}</span>
        ) : null}
      </div>
      {footnote ? <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-secondary)" }}>{footnote}</div> : null}
    </div>
  );
}
