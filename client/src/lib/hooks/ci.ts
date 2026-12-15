/* hooks/ci.ts — React Query hooks for Export-to-CI and CI Runs.
   Type-only imports from @devdigest/shared (a runtime import breaks the Next build).
   Preview / export / zip return a settled `CiResult` instead of throwing, so the
   wizard maps typed error codes inline without the global mutation-error toast
   firing a second time. */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, API_BASE } from "../api";
import type {
  CiExport,
  CiExportInputBody,
  CiInstallation,
  CiPreview,
  CiRefreshInput,
  CiRefreshResult,
  CiRun,
  CiRunsQuery,
} from "@devdigest/shared";

export type CiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

/** Filters of `GET /ci-runs` (every field optional; the server applies defaults). */
export interface CiRunsParams {
  agent_id?: string;
  repo?: string;
  status?: CiRunsQuery["status"];
  limit?: number;
}

export const ciKeys = {
  all: ["ci"] as const,
  installations: (agentId: string) => ["ci", "installations", agentId] as const,
  runs: (params: CiRunsParams) => ["ci", "runs", params] as const,
};

async function settle<T>(run: () => Promise<T>): Promise<CiResult<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (e) {
    if (e instanceof ApiError) return { ok: false, error: e };
    throw e;
  }
}

export function useCiInstallations(agentId: string | null | undefined) {
  return useQuery({
    queryKey: ciKeys.installations(agentId ?? ""),
    queryFn: () => api.get<CiInstallation[]>(`/agents/${agentId}/ci-installations`),
    enabled: !!agentId,
  });
}

export function useCiRuns(params: CiRunsParams) {
  return useQuery({
    queryKey: ciKeys.runs(params),
    queryFn: () => {
      const sp = new URLSearchParams();
      if (params.agent_id) sp.set("agent_id", params.agent_id);
      if (params.repo) sp.set("repo", params.repo);
      if (params.status) sp.set("status", params.status);
      if (params.limit) sp.set("limit", String(params.limit));
      const qs = sp.toString();
      return api.get<CiRun[]>(`/ci-runs${qs ? `?${qs}` : ""}`);
    },
  });
}

/** Pull-based sync. A 409 `refresh_in_progress` resolves to `null` (no-op, no toast). */
export function useCiRefresh() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input?: CiRefreshInput): Promise<CiRefreshResult | null> => {
      try {
        return await api.post<CiRefreshResult>("/ci-runs/refresh", input ?? {});
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) return null;
        throw e;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ciKeys.all }),
  });
}

export interface CiExportArgs {
  agentId: string;
  input: CiExportInputBody;
}

export function useCiPreview() {
  return useMutation({
    mutationFn: ({ agentId, input }: CiExportArgs) =>
      settle(() => api.post<CiPreview>(`/agents/${agentId}/export-ci/preview`, input)),
  });
}

export function useCiExport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ agentId, input }: CiExportArgs) =>
      settle(() => api.post<CiExport>(`/agents/${agentId}/export-ci`, input)),
    onSuccess: (res) => {
      if (res.ok) qc.invalidateQueries({ queryKey: ciKeys.all });
    },
  });
}

/** POSTs the export input, then hands the zip to the browser through an object-URL anchor. */
export async function downloadCiZip(agentId: string, input: CiExportInputBody): Promise<CiResult<void>> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/agents/${agentId}/export-ci/zip`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch (e) {
    return { ok: false, error: new ApiError("Cannot reach the DevDigest engine.", 0, "network_error", e) };
  }
  if (!res.ok) {
    let code: string | undefined;
    let message = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      code = body?.error?.code;
      message = body?.error?.message ?? message;
    } catch {
      /* non-JSON error body */
    }
    return { ok: false, error: new ApiError(message, res.status, code) };
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filenameFrom(res.headers.get("content-disposition")) ?? "devdigest-ci.zip";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return { ok: true, data: undefined };
}

function filenameFrom(disposition: string | null): string | null {
  const m = disposition?.match(/filename="([^"\\/]+)"/);
  return m?.[1] ?? null;
}
