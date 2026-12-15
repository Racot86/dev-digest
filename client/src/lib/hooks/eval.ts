/* hooks/eval.ts — React Query hooks for the Eval pipeline (cases, runs, compare, dashboard).
   Type-only imports from @devdigest/shared (a runtime import breaks the Next build).
   Errors are ApiError: callers read `.status` / `.code` / `.details` for 409
   (`existing_case_id` / `active_run_id`), 422 codes and 429. */
"use client";

import { useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type {
  EvalCase,
  EvalCaseCreateBody,
  EvalCaseDraft,
  EvalCaseTrial,
  EvalCasePatch,
  EvalCompare,
  EvalDashboard,
  EvalAgentSummary,
  EvalRun,
  EvalRunDetail,
  EvalRunPage,
} from "@devdigest/shared";

export const EVAL_POLL_MS = 3000;

export const evalKeys = {
  cases: (agentId: string) => ["eval-cases", agentId] as const,
  runs: (agentId: string) => ["eval-runs", agentId] as const,
  status: (runId: string) => ["eval-run-status", runId] as const,
  detail: (runId: string) => ["eval-run", runId] as const,
  compare: (a: string, b: string) => ["eval-compare", a, b] as const,
  summary: (agentId: string) => ["eval-summary", agentId] as const,
  dashboard: ["eval-dashboard"] as const,
  preview: (findingId: string) => ["eval-case-preview", findingId] as const,
};

const isActive = (s: EvalRun["status"] | undefined) => s === "queued" || s === "running";

export function useEvalCases(agentId: string | null | undefined) {
  return useQuery({
    queryKey: evalKeys.cases(agentId ?? ""),
    queryFn: () => api.get<EvalCase[]>(`/agents/${agentId}/eval-cases`),
    enabled: !!agentId,
  });
}

/** Light run list (no snapshots / findings). */
export function useEvalRuns(agentId: string | null | undefined, cursor?: string) {
  return useQuery({
    queryKey: [...evalKeys.runs(agentId ?? ""), cursor ?? null],
    queryFn: () =>
      api.get<EvalRunPage>(
        `/agents/${agentId}/eval-runs${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
      ),
    enabled: !!agentId,
  });
}

/** Polls the light status endpoint every 3 s while queued/running; refreshes dependents on a terminal state. */
export function useEvalRunStatus(runId: string | null | undefined, agentId?: string | null) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: evalKeys.status(runId ?? ""),
    queryFn: () => api.get<EvalRun>(`/eval-runs/${runId}/status`),
    enabled: !!runId,
    refetchInterval: (q) => (isActive(q.state.data?.status) ? EVAL_POLL_MS : false),
  });
  const status = query.data?.status;
  useEffect(() => {
    if (!status || isActive(status)) return;
    qc.invalidateQueries({ queryKey: ["eval-runs"] });
    qc.invalidateQueries({ queryKey: ["eval-summary"] });
    qc.invalidateQueries({ queryKey: ["eval-dashboard"] });
    qc.invalidateQueries({ queryKey: ["eval-cases"] });
    if (runId) qc.invalidateQueries({ queryKey: evalKeys.detail(runId) });
  }, [status, runId, agentId, qc]);
  return query;
}

/** Heavy run detail; fetch only when the drawer is open (`enabled`). */
export function useEvalRunDetail(runId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: evalKeys.detail(runId ?? ""),
    queryFn: () => api.get<EvalRunDetail>(`/eval-runs/${runId}`),
    enabled: !!runId && enabled,
  });
}

export function useEvalCompare(a: string | null | undefined, b: string | null | undefined) {
  return useQuery({
    queryKey: evalKeys.compare(a ?? "", b ?? ""),
    queryFn: () =>
      api.get<EvalCompare>(
        `/eval-runs/compare?a=${encodeURIComponent(a!)}&b=${encodeURIComponent(b!)}`,
      ),
    enabled: !!a && !!b,
  });
}

export function useEvalAgentSummary(agentId: string | null | undefined) {
  return useQuery({
    queryKey: evalKeys.summary(agentId ?? ""),
    queryFn: () => api.get<EvalAgentSummary>(`/agents/${agentId}/eval-summary`),
    enabled: !!agentId,
  });
}

export function useEvalDashboard() {
  return useQuery({
    queryKey: evalKeys.dashboard,
    queryFn: () => api.get<EvalDashboard>("/eval/dashboard"),
  });
}

/** GET preview of a finding-sourced case; never persisted. 409 carries `existing_case_id`. */
export function useEvalCasePreview(findingId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: evalKeys.preview(findingId ?? ""),
    queryFn: () => api.get<EvalCaseDraft>(`/findings/${findingId}/eval-case-preview`),
    enabled: !!findingId && enabled,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
}

export function useCreateEvalCase(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: EvalCaseCreateBody) =>
      api.post<EvalCase>(`/agents/${agentId}/eval-cases`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: evalKeys.cases(agentId) });
      qc.invalidateQueries({ queryKey: evalKeys.dashboard });
    },
  });
}

export function usePatchEvalCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: EvalCasePatch }) =>
      api.patch<EvalCase>(`/eval-cases/${id}`, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["eval-cases"] });
      qc.invalidateQueries({ queryKey: evalKeys.dashboard });
    },
  });
}

export function useDeleteEvalCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<void>(`/eval-cases/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["eval-cases"] });
      qc.invalidateQueries({ queryKey: evalKeys.dashboard });
    },
  });
}

/** Starts a run (202). 409 `active_run_id`, 422 `no_active_cases` / `too_many_cases`, 429 surface as ApiError. */
export function useStartEvalRun(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<EvalRun>(`/agents/${agentId}/eval-runs`),
    onSuccess: (run) => {
      qc.setQueryData(evalKeys.status(run.id), run);
      qc.invalidateQueries({ queryKey: evalKeys.runs(agentId) });
      qc.invalidateQueries({ queryKey: evalKeys.dashboard });
    },
  });
}

/** Dry-run of a not-yet-saved case (the body Save would send). Nothing is persisted server-side. */
export function useTryEvalCase(agentId: string) {
  return useMutation({
    mutationFn: (body: EvalCaseCreateBody) =>
      api.post<EvalCaseTrial>(`/agents/${agentId}/eval-cases/try`, body),
  });
}

/** Dry-run of one saved case. Does not create a run, so no cache is invalidated. */
export function useTrySavedEvalCase() {
  return useMutation({
    mutationFn: (id: string) => api.post<EvalCaseTrial>(`/eval-cases/${id}/try`),
  });
}
