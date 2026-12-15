/* Tabs + detail mode: one tab per agent, its summary and full finding cards. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { CircularScore, Icon, MonoLink } from "@devdigest/ui";
import type { AgentColumn, FindingActionKind } from "@devdigest/shared";
import { formatCost } from "@/lib/cost";
import { FindingCardEval } from "@/app/repos/[repoId]/pulls/[number]/_components/FindingCard";
import { agentColor, formatSeconds, sortedFindings } from "../../helpers";
import { s } from "../../styles";

export interface TabsViewProps {
  columns: AgentColumn[];
  onViewTrace: (c: AgentColumn) => void;
  onAction: (findingId: string, action: FindingActionKind, reply?: string) => Promise<unknown>;
  pending: boolean;
}

export function TabsView({ columns, onViewTrace, onAction, pending }: TabsViewProps) {
  const t = useTranslations("runs");
  const [sel, setSel] = React.useState(0);
  const idx = Math.min(sel, columns.length - 1);
  const column = columns[idx];
  if (!column) return null;
  const color = agentColor(idx);

  return (
    <div>
      <div role="tablist" aria-label={t("page.agentTabs")} style={s.tabStrip}>
        {columns.map((c, i) => {
          const on = i === idx;
          return (
            <button
              key={c.run_id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setSel(i)}
              style={s.tab(on, agentColor(i))}
            >
              <Icon.Cpu size={15} style={{ color: on ? agentColor(i) : "var(--text-muted)" }} />
              <span style={s.tabName(on)}>{c.agent_name}</span>
              <span className="tnum" style={s.tabScore(c.score)}>
                {c.score ?? "—"}
              </span>
            </button>
          );
        })}
      </div>
      <div role="tabpanel" style={s.detail}>
        <div style={s.detailCard(color)}>
          {column.score != null && <CircularScore score={column.score} size={44} />}
          <div>
            <div style={s.detailName(color)}>{column.agent_name}</div>
            <p style={s.detailSummary}>
              {column.status === "failed"
                ? t("page.failedReason", { reason: column.error ?? "—" })
                : (column.summary ?? t("tabs.noSummary"))}
            </p>
          </div>
          <div style={s.detailRight}>
            <MonoLink onClick={() => onViewTrace(column)}>{t("viewTrace")}</MonoLink>
            <span className="mono tnum" style={s.monoStat}>
              {formatSeconds(column.duration_ms)}s · {formatCost(column.cost_usd)}
            </span>
          </div>
        </div>
        <div style={s.findingList}>
          {column.findings.length === 0 && <div style={s.emptyNote}>{t("column.noFindings")}</div>}
          {sortedFindings(column).map((f) => (
            <FindingCardEval
              key={f.id}
              f={f}
              agentId={column.agent_id}
              pending={pending}
              onAction={(a, reply) => void onAction(f.id, a, reply)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
