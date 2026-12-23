"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { PerfAgentRow } from "@devdigest/shared";
import {
  AcceptRate,
  formatDateTime,
  formatDuration,
  modelName,
  performanceStyles as ps,
  statsHref,
  type Period,
} from "@/components/performance";
import { formatCost } from "@/lib/cost";

type Props = { row: PerfAgentRow; minDecided: number; period: Period };

/** One agent; expanding shows its per-model split (no request is made). */
export function AgentRow({ row, minDecided, period }: Props) {
  const t = useTranslations("agentPerformance");
  const [open, setOpen] = React.useState(false);
  const name = row.agent_name ?? t("deletedAgents");
  const expandable = row.models.length > 0;

  return (
    <>
      <tr>
        <td style={ps.td}>
          <button
            type="button"
            style={ps.textButton}
            disabled={!expandable}
            aria-expanded={expandable ? open : undefined}
            onClick={() => setOpen((v) => !v)}
          >
            <span aria-hidden="true">{expandable ? (open ? "▾" : "▸") : "·"}</span>
            {name}
          </button>
          {row.runs === 0 && <div style={ps.muted}>{t("table.noRuns")}</div>}
        </td>
        <td style={ps.td}>
          {row.runs}
          {row.unpriced_runs > 0 && <div style={ps.muted}>{t("unpricedShort", { count: row.unpriced_runs })}</div>}
        </td>
        <td style={ps.td}>{formatCost(row.avg_cost_usd)}</td>
        <td style={ps.td}>{formatDuration(row.avg_duration_ms)}</td>
        <td style={ps.td}>
          <AcceptRate metrics={row} minDecided={minDecided} />
        </td>
        <td style={ps.td}>{formatDateTime(row.last_run_at)}</td>
        <td style={ps.td}>
          {row.agent_id && (
            <Link href={statsHref(row.agent_id, period)} aria-label={t("table.viewAgent", { name })}>
              {t("table.view")}
            </Link>
          )}
        </td>
      </tr>
      {open &&
        row.models.map((m) => (
          <tr key={`${m.provider}/${m.model}`}>
            <td style={{ ...ps.subTd, paddingLeft: 32 }} className="mono">
              {modelName(m, t("unknownModel"))}
            </td>
            <td style={ps.subTd}>{m.runs}</td>
            <td style={ps.subTd}>
              {formatCost(m.avg_cost_usd)}
              <div style={ps.muted}>{t("totalOf", { cost: formatCost(m.total_cost_usd) })}</div>
            </td>
            <td style={ps.subTd}>{formatDuration(m.avg_duration_ms)}</td>
            <td style={ps.subTd}>
              <AcceptRate metrics={m} minDecided={minDecided} />
            </td>
            <td style={ps.subTd}>{formatDateTime(m.last_run_at)}</td>
            <td style={ps.subTd} />
          </tr>
        ))}
    </>
  );
}
