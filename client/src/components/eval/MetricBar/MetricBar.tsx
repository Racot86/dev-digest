/* MetricBar — coloured horizontal bar + percentage ("82%"); "—" and an empty track when there is no value. */
import { fmtPct } from "../helpers";

export function MetricBar({ value, color }: { value: number | null | undefined; color: string }) {
  const pct = value == null ? 0 : Math.max(0, Math.min(1, value)) * 100;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <span style={{ width: 64, height: 5, borderRadius: 3, background: "var(--bg-hover)", overflow: "hidden", display: "inline-block" }} aria-hidden="true">
        <span style={{ display: "block", width: `${pct}%`, height: "100%", background: color, borderRadius: 3 }} />
      </span>
      <span className="tnum" style={{ fontSize: 12, color: "var(--text-secondary)", minWidth: 32, textAlign: "right" }}>{fmtPct(value)}</span>
    </span>
  );
}
