/* Header row of the results screen: Configure run, title, recent runs, view switch. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Dropdown, Icon } from "@devdigest/ui";
import type { MultiAgentRun } from "@devdigest/shared";
import { useMultiAgentRuns } from "@/lib/hooks/multi-agent";
import { RECENT_RUNS_LIMIT } from "../../constants";
import { configureHref } from "../../helpers";
import { s } from "../../styles";

export type ResultsView = "columns" | "tabs";

export interface ResultsHeaderProps {
  repoId: string;
  run: MultiAgentRun;
  view: ResultsView;
  onView: (v: ResultsView) => void;
}

export function ResultsHeader({ repoId, run, view, onView }: ResultsHeaderProps) {
  const t = useTranslations("runs");
  const router = useRouter();
  const { data: recent } = useMultiAgentRuns(repoId);
  const agentIds = run.columns.flatMap((c) => (c.agent_id ? [c.agent_id] : []));

  const items = (recent ?? []).slice(0, RECENT_RUNS_LIMIT).map((r) => ({
    label: t("page.recentRun", {
      number: r.pr_number ?? 0,
      title: r.pr_title ?? t("page.untitledPr"),
      time: new Date(r.ran_at).toLocaleString(),
      count: r.agent_count,
      status: t(`page.status.${r.status}`),
    }),
    onClick: () => router.push(`/repos/${repoId}/multi-agent?run=${r.id}`),
  }));

  return (
    <div style={s.headerRow}>
      <button
        type="button"
        style={s.pillBtn}
        onClick={() => router.push(configureHref(repoId, run.pr_id, agentIds))}
      >
        <Icon.Settings size={14} />
        {t("page.configureRun")}
      </button>
      <h1 style={s.h1}>{t("page.title")}</h1>
      <span style={s.muted12}>{t("page.agentsParallel", { count: run.agent_count })}</span>
      <div style={s.headerRight}>
        {items.length > 0 && (
          <Dropdown
            align="right"
            width={460}
            trigger={
              <Button kind="secondary" size="sm" iconRight="ChevronDown">
                {t("page.recentRuns")}
              </Button>
            }
            items={items}
          />
        )}
        <Button
          kind="secondary"
          size="sm"
          icon="Plus"
          onClick={() => router.push(configureHref(repoId, run.pr_id, agentIds))}
        >
          {t("page.startNew")}
        </Button>
        <div role="group" aria-label={t("page.viewLabel")} style={s.segmented}>
          {(["columns", "tabs"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={view === k}
              onClick={() => onView(k)}
              style={s.segBtn(view === k)}
            >
              {t(`page.view.${k}`)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
