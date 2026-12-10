/* MetricCard — one compare metric: "old → new" with a better/worse delta chip. */
"use client";

export interface MetricCardProps {
  label: string;
  oldText: string;
  newText: string;
  /** Colour of the new value (metric colour; cost stays neutral). */
  color: string;
  deltaText: string;
  /** true = green, false = red, null = neutral (no change / unknown). */
  better: boolean | null;
}

const card: React.CSSProperties = {
  flex: 1, minWidth: 0, padding: "12px 14px", background: "var(--bg-surface)",
  border: "1px solid var(--border)", borderRadius: 8,
};

export function MetricCard({ label, oldText, newText, color, deltaText, better }: MetricCardProps) {
  const deltaColor = better == null ? "var(--text-muted)" : better ? "var(--ok)" : "var(--crit)";
  return (
    <div style={card} data-metric={label}>
      <div style={{ fontSize: 10, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--text-muted)", fontWeight: 600, marginBottom: 8 }}>{label}</div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "2px 8px" }}>
        <span className="tnum" style={{ fontSize: 13, color: "var(--text-muted)" }}>{oldText}</span>
        <span aria-hidden="true" style={{ fontSize: 12, color: "var(--text-muted)" }}>→</span>
        <span className="tnum" style={{ fontSize: 22, fontWeight: 700, color }}>{newText}</span>
        <span className="tnum" style={{ fontSize: 11, fontWeight: 600, color: deltaColor }}>{deltaText}</span>
      </div>
    </div>
  );
}
