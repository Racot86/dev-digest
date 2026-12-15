/* RunResults — one multi-agent run: header, meta row, Columns or Tabs view,
   and the "Where agents disagree" section. Polls (via the hook) while any
   column is running. The trace drawer is the only SSE consumer. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import type { AgentColumn, FindingActionKind } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { useMultiAgentRun } from "@/lib/hooks/multi-agent";
import { useFindingAction } from "@/lib/hooks/reviews";
import RunTraceDrawer from "@/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer";
import { configureHref } from "../../helpers";
import { Disagreements } from "../Disagreements";
import { ColumnsView } from "./ColumnsView";
import { MetaRow } from "./MetaRow";
import { ResultsHeader, type ResultsView } from "./ResultsHeader";
import { TabsView } from "./TabsView";

export function RunResults({ repoId, id }: { repoId: string; id: string }) {
  const t = useTranslations("runs");
  const router = useRouter();
  const { data: run, isLoading, isError, error, refetch } = useMultiAgentRun(id);
  const act = useFindingAction();
  const [view, setView] = React.useState<ResultsView>("columns");
  const [traceRunId, setTraceRunId] = React.useState<string | null>(null);

  if (isLoading) return <Skeleton height={240} />;

  if (isError && error instanceof ApiError && error.status === 404) {
    return (
      <EmptyState
        icon="Cpu"
        title={t("page.notFound.title")}
        body={t("page.notFound.body")}
        cta={t("page.notFound.cta")}
        onCta={() => router.push(configureHref(repoId))}
      />
    );
  }
  if (isError || !run) {
    return (
      <ErrorState
        title={t("page.loadError.title")}
        body={error instanceof ApiError ? error.message : t("page.loadError.body")}
        onRetry={() => refetch()}
      />
    );
  }

  const traceColumn: AgentColumn | undefined = run.columns.find((c) => c.run_id === traceRunId);
  const onAction = (findingId: string, action: FindingActionKind, reply?: string) =>
    act.mutateAsync({ findingId, action, reply, prId: run.pr_id }).then(() => refetch());

  return (
    <>
      <ResultsHeader repoId={repoId} run={run} view={view} onView={setView} />
      <MetaRow run={run} />
      {view === "columns" ? (
        <ColumnsView columns={run.columns} onViewTrace={(c) => setTraceRunId(c.run_id)} />
      ) : (
        <TabsView
          columns={run.columns}
          onViewTrace={(c) => setTraceRunId(c.run_id)}
          onAction={onAction}
          pending={act.isPending}
        />
      )}
      <Disagreements groups={run.groups} />
      {traceColumn && (
        <RunTraceDrawer
          runId={traceColumn.run_id}
          agentName={traceColumn.agent_name}
          prNumber={run.pr_number ?? null}
          findings={traceColumn.findings}
          running={traceColumn.status === "running"}
          onClose={() => setTraceRunId(null)}
        />
      )}
    </>
  );
}
