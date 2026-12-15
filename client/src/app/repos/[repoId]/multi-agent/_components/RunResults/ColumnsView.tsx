/* Columns mode: one card per agent in a horizontally scrollable grid. */
"use client";

import React from "react";
import type { AgentColumn } from "@devdigest/shared";
import { agentColor } from "../../helpers";
import { s } from "../../styles";
import { ColumnCard } from "./ColumnCard";

export function ColumnsView({
  columns,
  onViewTrace,
}: {
  columns: AgentColumn[];
  onViewTrace: (c: AgentColumn) => void;
}) {
  return (
    <div style={s.columnsWrap}>
      <div style={s.columnsGrid(columns.length)}>
        {columns.map((c, i) => (
          <ColumnCard key={c.run_id} column={c} color={agentColor(i)} onViewTrace={() => onViewTrace(c)} />
        ))}
      </div>
    </div>
  );
}
