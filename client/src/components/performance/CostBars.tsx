import React from "react";
import { BarRow } from "@devdigest/ui";
import { formatCost } from "../../lib/cost";
import { s } from "./styles";

export interface CostBar {
  key: string;
  label: string;
  cost_usd: number | null;
}

/** Cost breakdown as horizontal bars; an unpriced entry shows "—", not $0.00. */
export function CostBars({ title, bars }: { title: string; bars: CostBar[] }) {
  const max = Math.max(0, ...bars.map((b) => b.cost_usd ?? 0)) || 1;
  return (
    <section style={s.card} aria-label={title}>
      <h2 style={s.cardLabel}>{title}</h2>
      {bars.map((b) => (
        // The label is truncated by BarRow; the title keeps the full name readable.
        <div key={b.key} title={b.label}>
          <BarRow label={b.label} value={b.cost_usd ?? 0} max={max} suffix={formatCost(b.cost_usd)} />
        </div>
      ))}
    </section>
  );
}
