/* hooks/conventions.ts — React Query hooks for the Conventions Extractor. */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type {
  ConventionCandidate,
  ConventionExtractResult,
  ConventionSkillDraft,
  ConventionStatus,
  Skill,
} from "@devdigest/shared";

const key = (repoId: string | null | undefined) => ["conventions", repoId] as const;

export function useConventions(repoId: string | null | undefined) {
  return useQuery({
    queryKey: key(repoId),
    queryFn: () => api.get<ConventionCandidate[]>(`/repos/${repoId}/conventions`),
    enabled: !!repoId,
  });
}

/** Run the analysis. The response carries the fresh list, so it is written straight into the cache. */
export function useExtractConventions(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<ConventionExtractResult>(`/repos/${repoId}/conventions/extract`),
    onSuccess: (result) => qc.setQueryData(key(repoId), result.candidates),
  });
}

export interface UpdateConventionInput {
  id: string;
  patch: { status?: ConventionStatus; rule?: string };
}

export function useUpdateConvention(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: UpdateConventionInput) =>
      api.patch<ConventionCandidate>(`/conventions/${id}`, patch),
    onSuccess: (updated) =>
      qc.setQueryData<ConventionCandidate[]>(key(repoId), (list) =>
        list?.map((c) => (c.id === updated.id ? updated : c)),
      ),
  });
}

export function useConventionSkillDraft(repoId: string) {
  return useMutation({
    mutationFn: (conventionIds?: string[]) =>
      api.post<ConventionSkillDraft>(`/repos/${repoId}/conventions/skill-draft`, {
        ...(conventionIds ? { convention_ids: conventionIds } : {}),
      }),
  });
}

export function useCreateConventionSkill(repoId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (draft: ConventionSkillDraft) =>
      api.post<Skill>(`/repos/${repoId}/conventions/skill`, draft),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["skills"] }),
  });
}
