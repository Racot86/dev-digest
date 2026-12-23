import React from "react";
import { s } from "./styles";

export function StatCard({ label, value, note }: { label: string; value: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div style={s.card} role="group" aria-label={label}>
      <div style={s.cardLabel}>{label}</div>
      <div style={s.cardValue}>{value}</div>
      {note && <div style={s.muted}>{note}</div>}
    </div>
  );
}
