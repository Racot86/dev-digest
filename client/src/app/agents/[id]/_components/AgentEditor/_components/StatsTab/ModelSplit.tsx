"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { PerfModelSplit } from "@devdigest/shared";
import { AcceptRate, formatDuration, modelName, performanceStyles as ps } from "@/components/performance";
import { formatCost } from "@/lib/cost";

const COLUMNS = ["model", "runs", "totalCost", "avgCost", "avgDuration", "acceptRate"] as const;

export function ModelSplit({ models, minDecided }: { models: PerfModelSplit[]; minDecided: number }) {
  const t = useTranslations("agentPerformance");
  return (
    <div style={ps.tableWrap}>
      <table style={ps.table} aria-label={t("stats.byModel")}>
        <thead>
          <tr>
            {COLUMNS.map((c) => (
              <th key={c} style={ps.th}>
                {t(`table.${c}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {models.map((m) => (
            <tr key={`${m.provider}/${m.model}`}>
              <td style={ps.td} className="mono">
                {modelName(m, t("unknownModel"))}
              </td>
              <td style={ps.td}>{m.runs}</td>
              <td style={ps.td}>{formatCost(m.total_cost_usd)}</td>
              <td style={ps.td}>{formatCost(m.avg_cost_usd)}</td>
              <td style={ps.td}>{formatDuration(m.avg_duration_ms)}</td>
              <td style={ps.td}>
                <AcceptRate metrics={m} minDecided={minDecided} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
