"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, SectionLabel } from "@devdigest/ui";
import type { IconName } from "@devdigest/ui";
import type { BlastRadius } from "@devdigest/shared";
import { BlastGraph } from "./BlastGraph";
import { BlastSymbolRow } from "./BlastSymbolRow";
import { DegradedBadge } from "./DegradedBadge";
import { statItems, statsOf, type StatKey } from "./helpers";
import { ViewToggle, type BlastView } from "./ViewToggle";
import { s } from "./styles";

const STAT_ICONS: Record<StatKey, "Code" | "GitBranch" | "Globe" | "Clock"> = {
  symbols: "Code",
  callers: "GitBranch",
  endpoints: "Globe",
  crons: "Clock",
};

interface BlastRadiusViewProps {
  data: BlastRadius;
  repoFullName: string | null;
  headSha: string | null;
  onResync: () => void;
  resyncPending: boolean;
  resyncError: boolean;
  stillDegraded?: boolean;
}

export function BlastRadiusView({
  data,
  repoFullName,
  headSha,
  onResync,
  resyncPending,
  resyncError,
  stillDegraded = false,
}: BlastRadiusViewProps) {
  const t = useTranslations("blast");
  const [view, setView] = React.useState<BlastView>("tree");
  const stats = statsOf(data);
  const unattributed = data.unattributed_endpoints ?? [];

  return (
    <div>
      <SectionLabel icon={"Zap" satisfies IconName}>{t("title")}</SectionLabel>

      {data.degraded === true && (
        <DegradedBadge
          reason={data.reason}
          onResync={onResync}
          resyncPending={resyncPending}
          resyncError={resyncError}
          stillDegraded={stillDegraded}
        />
      )}

      <div style={s.headerRow}>
      <div style={s.statsInline}>
        {statItems(stats).map(({ key, value }) => {
          const I = Icon[STAT_ICONS[key]];
          return (
            <span key={key} style={s.stat}>
              <I size={14} style={s.statIcon} aria-hidden="true" />
              <span className="tnum" style={s.statValue}>{value}</span>
              <span>{t(`stat.${key}`, { count: value })}</span>
            </span>
          );
        })}
      </div>
      <ViewToggle view={view} onChange={setView} />
      </div>

      {view === "graph" ? (
        <BlastGraph data={data} repoFullName={repoFullName} headSha={headSha} />
      ) : data.downstream.length === 0 ? (
        <p style={s.text}>{t("noDownstream", { count: stats.symbols })}</p>
      ) : (
        <ul style={s.list}>
          {data.downstream.map((impact, i) => (
            <BlastSymbolRow
              key={`${impact.symbol}:${impact.file ?? ""}`}
              impact={impact}
              repoFullName={repoFullName}
              headSha={headSha}
              defaultOpen={i === 0}
            />
          ))}
        </ul>
      )}

      {unattributed.length > 0 && (
        <div style={s.unattributed}>
          <p style={s.muted}>{t("unattributed")}</p>
          <div style={s.chips} role="group" aria-label={t("unattributed")}>
            {unattributed.map((e) => (
              <Badge key={e} icon="Globe" mono color="var(--accent-text)" bg="var(--accent-bg)">
                {e}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {data.limits && (
        <p style={s.note}>{t("limitNote", { max: data.limits.max_callers_per_symbol })}</p>
      )}
    </div>
  );
}
