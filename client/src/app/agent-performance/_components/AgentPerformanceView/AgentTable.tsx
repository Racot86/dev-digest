"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { PerfAgentRow } from "@devdigest/shared";
import { performanceStyles as ps, type Period } from "@/components/performance";
import { AgentRow } from "./AgentRow";
import { nextSort, sortRows, type Sort, type SortKey } from "./sort";

const COLUMNS: SortKey[] = ["agent", "runs", "avgCost", "avgDuration", "acceptRate", "lastRun"];

type Props = { rows: PerfAgentRow[]; minDecided: number; period: Period };

export function AgentTable({ rows, minDecided, period }: Props) {
  const t = useTranslations("agentPerformance.table");
  const [sort, setSort] = React.useState<Sort>({ key: "runs", dir: "desc" });

  return (
    <div style={ps.tableWrap}>
      <table style={ps.table} aria-label={t("label")}>
        <thead>
          <tr>
            {COLUMNS.map((key) => {
              const on = sort.key === key;
              return (
                <th key={key} style={ps.th} aria-sort={on ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
                  <button type="button" style={ps.textButton} onClick={() => setSort(nextSort(sort, key))}>
                    {t(key)}
                    {on && <span aria-hidden="true">{sort.dir === "asc" ? "▲" : "▼"}</span>}
                  </button>
                </th>
              );
            })}
            <th style={ps.th}>
              <span className="sr-only">{t("view")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {sortRows(rows, sort).map((row) => (
            <AgentRow key={row.agent_id ?? "deleted"} row={row} minDecided={minDecided} period={period} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
