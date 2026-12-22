/* One agent's column: header (name, status, time/cost, score), findings, footer. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { CircularScore, Icon, MonoLink, SEV } from "@devdigest/ui";
import type { AgentColumn } from "@devdigest/shared";
import { formatCost } from "@/lib/cost";
import { SEVERITY_COLOR } from "../../constants";
import { formatSeconds, sortedFindings } from "../../helpers";
import { s } from "../../styles";

export interface ColumnCardProps {
  column: AgentColumn;
  color: string;
  onViewTrace: () => void;
}

export function ColumnCard({ column, color, onViewTrace }: ColumnCardProps) {
  const t = useTranslations("runs");
  const findings = sortedFindings(column);
  return (
    <div style={s.column}>
      <div style={s.columnHead(color)}>
        <div style={s.headLine}>
          <span style={s.iconTile(color)}>
            <Icon.Cpu size={16} />
          </span>
          <div style={s.headText}>
            <div style={s.agentName}>{column.agent_name}</div>
            <div className="mono" style={s.monoStat}>
              {formatSeconds(column.duration_ms)}s · {formatCost(column.cost_usd)}
            </div>
            <div style={s.statusLabel(column.status)}>{t(`page.status.${column.status}`)}</div>
          </div>
          {column.score != null && <CircularScore score={column.score} size={32} stroke={3.5} />}
        </div>
      </div>
      <div style={s.columnBody}>
        {column.status === "failed" && (
          <div role="alert" style={s.failReason}>
            {t("page.failedReason", { reason: column.error ?? "—" })}
          </div>
        )}
        {findings.length === 0 && column.status !== "failed" ? (
          <div style={s.emptyNote}>{t("column.noFindings")}</div>
        ) : (
          findings.map((f) => {
            const sev = SEV[f.severity];
            const SevIcon = Icon[sev.icon];
            return (
              <div key={f.id} style={s.miniFinding(SEVERITY_COLOR[f.severity])}>
                <div style={s.miniTitleRow}>
                  <SevIcon size={12} style={{ color: sev.c, flexShrink: 0 }} />
                  <span style={s.miniTitle}>{f.title}</span>
                </div>
                <div className="mono" style={s.miniLoc}>
                  {f.file}:{f.start_line}
                </div>
              </div>
            );
          })
        )}
      </div>
      <div style={s.columnFoot}>
        <MonoLink onClick={onViewTrace}>{t("viewTrace")}</MonoLink>
        <span style={s.footCount}>{t("column.findingsCount", { count: column.findings.length })}</span>
      </div>
    </div>
  );
}
