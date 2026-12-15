/* MultiAgentView — /repos/:repoId/multi-agent. URL-driven state machine:
   ?view=configure[&pr&agents] → Configure, ?run=<id> → results, otherwise the
   latest run (or Configure when the repo has none). */
"use client";

import React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import { useMultiAgentRuns } from "@/lib/hooks/multi-agent";
import { parseIds } from "../../helpers";
import { ConfigureRun } from "../ConfigureRun";
import { RunResults } from "../RunResults";

export function MultiAgentView() {
  const t = useTranslations("runs");
  const { repoId } = useParams<{ repoId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const { activeRepo } = useActiveRepo();
  const repoNotFound = useRepoNotFound(repoId);

  const runParam = search.get("run");
  const configure = search.get("view") === "configure";
  const { data: recent, isLoading } = useMultiAgentRuns(runParam || configure ? null : repoId);

  const latestId = !runParam && !configure ? (recent?.[0]?.id ?? null) : null;
  React.useEffect(() => {
    if (latestId) router.replace(`/repos/${repoId}/multi-agent?run=${latestId}`);
  }, [latestId, repoId, router]);

  const crumb = [{ label: activeRepo?.full_name ?? repoId, mono: true }, { label: t("page.crumb") }];

  if (repoNotFound) {
    return (
      <AppShell crumb={crumb}>
        <RepoNotFound />
      </AppShell>
    );
  }

  let body: React.ReactNode;
  if (configure) {
    body = (
      <ConfigureRun
        key={`${search.get("pr")}|${search.get("agents")}`}
        repoId={repoId}
        initialPrId={search.get("pr")}
        initialAgentIds={parseIds(search.get("agents"))}
      />
    );
  } else if (runParam) {
    body = <RunResults key={runParam} repoId={repoId} id={runParam} />;
  } else if (isLoading) {
    body = <Skeleton height={240} />;
  } else if (recent && recent.length > 0 && recent[0]) {
    body = <RunResults key={recent[0].id} repoId={repoId} id={recent[0].id} />;
  } else {
    body = <ConfigureRun repoId={repoId} />;
  }

  return <AppShell crumb={crumb}>{body}</AppShell>;
}
