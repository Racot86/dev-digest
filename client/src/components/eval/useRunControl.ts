/* useRunControl — start an eval run for one agent and follow it until it finishes.
   Shared by the Evals tab and the per-agent eval page. */
"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { EvalRun } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { useEvalRunStatus, useStartEvalRun } from "@/lib/hooks/eval";

const isActive = (s: EvalRun["status"] | undefined) => s === "queued" || s === "running";

/** Pulls `active_run_id` out of a 409 body, if the server sent one. */
function activeRunIdFrom(err: unknown): string | null {
  if (!(err instanceof ApiError) || err.status !== 409) return null;
  const d = err.details as { active_run_id?: unknown } | null | undefined;
  return typeof d?.active_run_id === "string" ? d.active_run_id : null;
}

export function useRunControl(agentId: string, runs: EvalRun[] | undefined) {
  const t = useTranslations("eval.runControl");
  const start = useStartEvalRun(agentId);
  const [startedId, setStartedId] = useState<string | null>(null);
  const listActiveId = runs?.find((r) => isActive(r.status))?.id ?? null;
  const runId = listActiveId ?? startedId;
  const status = useEvalRunStatus(runId, agentId);
  const current = status.data ?? null;
  const busy = start.isPending || isActive(current?.status);

  let error: string | null = null;
  const err = start.error;
  if (err) {
    const code = err instanceof ApiError ? err.code : undefined;
    const st = err instanceof ApiError ? err.status : 0;
    if (st === 409) error = t("active");
    else if (st === 429) error = t("rateLimited");
    else if (code === "no_active_cases") error = t("noCases");
    else if (code === "too_many_cases") error = t("tooMany");
    else error = t("generic");
  }

  const run = () => {
    start.reset();
    start.mutate(undefined, {
      onSuccess: (r) => setStartedId(r.id),
      onError: (e) => {
        const id = activeRunIdFrom(e);
        if (id) setStartedId(id);
      },
    });
  };

  return { run, busy, error, current: isActive(current?.status) ? current : null };
}
