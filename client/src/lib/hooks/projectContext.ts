/* hooks/projectContext.ts — React Query hooks for Project Context discovery,
   document Preview, reindex, and attach-doc persistence for agents and skills. */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type {
  DiscoveredDocument,
  DiscoverySummary,
  DocumentContent,
  SetAttachedDocsBody,
  Agent,
  Skill,
} from "@devdigest/shared";

// ---------------------------------------------------------------------------
// Discovery
// ---------------------------------------------------------------------------

/**
 * List all discovered project-context documents for a repo, plus the summary
 * footer (document_count, total_estimated_tokens, refreshed_at, clone_available).
 */
export function useProjectContext(repoId: string | null | undefined) {
  return useQuery({
    queryKey: ["project-context", repoId],
    queryFn: () =>
      api.get<{ documents: DiscoveredDocument[]; summary: DiscoverySummary }>(
        `/repos/${repoId}/project-context`
      ),
    enabled: !!repoId,
  });
}

// ---------------------------------------------------------------------------
// Document Preview / Reindex
// ---------------------------------------------------------------------------

/**
 * Fetch the raw text of a single discovered document.
 * `path` is URL-encoded before being sent as a query param.
 */
export function useDocument(
  repoId: string | null | undefined,
  path: string | null | undefined
) {
  return useQuery({
    queryKey: ["project-document", repoId, path],
    queryFn: () =>
      api.get<DocumentContent>(
        `/repos/${repoId}/project-context/document?path=${encodeURIComponent(path!)}`
      ),
    enabled: !!repoId && !!path,
  });
}

/**
 * Re-run discovery on the server (the clone is a mirror of the remote, so this
 * is how out-of-band edits show up). The answer has the same shape as the list
 * query, so it is written straight into that cache; cached document texts are
 * invalidated because their content may have changed.
 */
export function useReindexProjectContext(repoId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api.post<{ documents: DiscoveredDocument[]; summary: DiscoverySummary }>(
        `/repos/${repoId}/project-context/reindex`
      ),
    onSuccess: (data) => {
      qc.setQueryData(["project-context", repoId], data);
      qc.invalidateQueries({ queryKey: ["project-document", repoId] });
    },
  });
}

// ---------------------------------------------------------------------------
// Attach docs — agent
// ---------------------------------------------------------------------------

/**
 * Shared optimistic attach-docs mutation: writes the new path list into the
 * cached entity on mutate, rolls back to the snapshot on error, and always
 * refetches when settled.
 */
function useSetAttachedDocs<T extends { attached_doc_paths?: string[] | null }>(
  key: readonly unknown[],
  url: string,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: SetAttachedDocsBody) => api.put<T>(url, body),
    onMutate: async (body) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<T>(key);
      if (previous) {
        qc.setQueryData<T>(key, { ...previous, attached_doc_paths: body.paths });
      }
      return { previous };
    },
    onError: (_err, _body, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: key });
    },
  });
}

// ---------------------------------------------------------------------------
// Attach docs — agent
// ---------------------------------------------------------------------------

/** Persist an ordered list of attached doc paths for an agent (optimistic, rolls back on error). */
export function useSetAgentDocs(agentId: string | null | undefined) {
  return useSetAttachedDocs<Agent>(["agent", agentId], `/agents/${agentId}/attached-docs`);
}

// ---------------------------------------------------------------------------
// Attach docs — skill
// ---------------------------------------------------------------------------

/** Persist an ordered list of attached doc paths for a skill (optimistic, rolls back on error). */
export function useSetSkillDocs(skillId: string | null | undefined) {
  return useSetAttachedDocs<Skill>(["skill", skillId], `/skills/${skillId}/attached-docs`);
}
