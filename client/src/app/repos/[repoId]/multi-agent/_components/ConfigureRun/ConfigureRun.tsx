/* ConfigureRun — pick a PR and the agents to fan out, then start a group run.
   Ported from screen_multiagent.jsx RunConfig. Selection is derived: `null`
   means "the enabled agents" until the user touches a card. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Dropdown, EmptyState, Icon, Skeleton } from "@devdigest/ui";
import { usePulls } from "@/lib/hooks";
import { useAgents } from "@/lib/hooks/agents";
import { useAgentRunEstimates, useStartMultiAgentRun } from "@/lib/hooks/multi-agent";
import { formatCost } from "@/lib/cost";
import { MAX_AGENTS } from "../../constants";
import { agentColor, formatEstimate, formatSeconds } from "../../helpers";
import { s } from "../../styles";
import { AgentPickCard } from "./AgentPickCard";
import { EstimateLine } from "./EstimateLine";

export interface ConfigureRunProps {
  repoId: string;
  initialPrId?: string | null;
  initialAgentIds?: string[] | null;
}

export function ConfigureRun({ repoId, initialPrId, initialAgentIds }: ConfigureRunProps) {
  const t = useTranslations("runs");
  const router = useRouter();
  const { data: pulls } = usePulls(repoId);
  const { data: agents, isLoading: agentsLoading } = useAgents();
  const { data: estimates } = useAgentRunEstimates();
  const start = useStartMultiAgentRun();

  const [prId, setPrId] = React.useState<string | null>(initialPrId ?? null);
  const [picked, setPicked] = React.useState<string[] | null>(initialAgentIds ?? null);

  const all = agents ?? [];
  const defaultIds = all.filter((a) => a.enabled).map((a) => a.id).slice(0, MAX_AGENTS);
  const known = new Set(all.map((a) => a.id));
  const selected = (picked ?? defaultIds).filter((id) => known.has(id)).slice(0, MAX_AGENTS);
  const pr = (pulls ?? []).find((p) => p.id != null && p.id === prId) ?? null;
  const allOn = selected.length === Math.min(all.length, MAX_AGENTS);

  const toggle = (id: string) =>
    setPicked(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const setAll = (on: boolean) => setPicked(on ? all.slice(0, MAX_AGENTS).map((a) => a.id) : []);

  const estimateById = new Map((estimates ?? []).map((e) => [e.agent_id, e]));
  const cardEstimate = (id: string): string | null => {
    const e = estimateById.get(id);
    if (!e || e.samples === 0 || e.avg_duration_ms == null) return null;
    return `${formatSeconds(e.avg_duration_ms)}s · ${formatCost(e.avg_cost_usd)}`;
  };
  const est = formatEstimate(selected, estimates);

  const submit = () => {
    if (!pr?.id || selected.length === 0) return;
    start
      .mutateAsync({ repoId, prId: pr.id, agentIds: selected })
      .then((res) =>
        router.replace(
          res.multi_agent_run_id
            ? `/repos/${repoId}/multi-agent?run=${res.multi_agent_run_id}`
            : `/repos/${repoId}/pulls/${pr.number}`,
        ),
      )
      .catch(() => undefined); // surfaced via start.isError
  };

  const prItems = (pulls ?? [])
    .filter((p) => p.id != null && p.status !== "stale")
    .map((p) => ({
      label: t("page.configure.prItem", { number: p.number, title: p.title }),
      icon: "GitPullRequest" as const,
      onClick: () => setPrId(p.id ?? null),
    }));

  if (!agentsLoading && all.length === 0) {
    return (
      <EmptyState
        icon="Cpu"
        title={t("page.noAgents.title")}
        body={t("page.noAgents.body")}
        cta={t("page.noAgents.cta")}
        onCta={() => router.push("/agents")}
      />
    );
  }

  const label =
    selected.length > 1
      ? t("page.configure.runN", { count: selected.length })
      : selected.length === 1
        ? t("page.configure.run1")
        : t("page.configure.selectAgents");
  const capped = selected.length >= MAX_AGENTS;

  return (
    <div style={s.page}>
      <h1 style={s.h1Config}>{t("page.configure.title")}</h1>
      <p style={s.subtitle}>{t("page.configure.subtitle")}</p>

      <div style={s.stepRow}>
        <span style={s.stepNum(true)}>1</span>
        <span style={s.stepLabel(true)}>{t("page.configure.stepPr")}</span>
      </div>
      <div style={{ ...s.stepBody, marginBottom: 24 }}>
        <Dropdown
          width={420}
          align="left"
          trigger={
            <Button kind="secondary" icon="GitPullRequest" iconRight="ChevronDown">
              {pr
                ? t("page.configure.prItem", { number: pr.number, title: pr.title })
                : t("page.configure.selectPr")}
            </Button>
          }
          items={prItems}
        />
        {pulls && prItems.length === 0 && <p style={s.hint}>{t("page.configure.noPulls")}</p>}
      </div>

      <div style={s.stepRow}>
        <span style={s.stepNum(!!pr)}>2</span>
        <span style={s.stepLabel(!!pr)}>{t("page.configure.stepAgents")}</span>
        {pr && (
          <button type="button" style={s.linkBtn} onClick={() => setAll(!allOn)}>
            {allOn ? t("page.configure.clearAll") : t("page.configure.selectAll")}
          </button>
        )}
      </div>
      {pr ? (
        agentsLoading ? (
          <div style={s.stepBody}>
            <Skeleton height={56} />
          </div>
        ) : (
          <div style={s.cardList}>
            {all.map((a, i) => (
              <AgentPickCard
                key={a.id}
                name={a.name}
                description={a.description}
                model={a.model}
                enabled={a.enabled}
                color={agentColor(i)}
                on={selected.includes(a.id)}
                locked={capped && !selected.includes(a.id)}
                estimate={cardEstimate(a.id)}
                onToggle={() => toggle(a.id)}
              />
            ))}
            {(capped || all.length > MAX_AGENTS) && (
              <p style={s.hint}>{t("page.configure.maxAgents", { max: MAX_AGENTS })}</p>
            )}
          </div>
        )
      ) : (
        <div style={s.pickPrBox}>
          <div style={s.pickPrIcon}>
            <Icon.GitPullRequest size={21} />
          </div>
          <div style={s.pickPrTitle}>{t("page.configure.pickPrFirst.title")}</div>
          <p style={s.pickPrBody}>{t("page.configure.pickPrFirst.body")}</p>
        </div>
      )}

      <div style={s.runBar}>
        <Button
          kind="primary"
          icon="Users"
          disabled={!pr || selected.length === 0 || start.isPending}
          loading={start.isPending}
          onClick={submit}
        >
          {start.isPending ? t("page.configure.starting") : label}
        </Button>
        {pr && selected.length > 0 && (
          <EstimateLine est={est} />
        )}
      </div>
      {start.isError && (
        <div role="alert" style={s.error}>
          {start.error instanceof Error ? start.error.message : t("page.configure.startFailed")}
        </div>
      )}
    </div>
  );
}
