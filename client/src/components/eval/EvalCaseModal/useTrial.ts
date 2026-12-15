/* useTrial — dry-run "Run case" for the modal: draft body or saved case, result kept as state. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EvalCaseCreateBody } from "@devdigest/shared";
import { useTryEvalCase, useTrySavedEvalCase } from "@/lib/hooks/eval";
import { ApiError } from "@/lib/api";
import type { TrialState } from "./TrialPanel";

export function useTrial(agentId: string | null) {
  const t = useTranslations("evalCase.trial");
  const draft = useTryEvalCase(agentId ?? "");
  const saved = useTrySavedEvalCase();
  const [state, setState] = React.useState<TrialState>(null);
  const handlers = {
    onSuccess: (trial: Extract<TrialState, { kind: "ok" }>["trial"]) => setState({ kind: "ok", trial }),
    onError: (e: unknown) => setState({ kind: "error", message: e instanceof ApiError && e.message ? e.message : t("failedGeneric") }),
  };
  const running = draft.isPending || saved.isPending;
  return {
    state,
    running,
    reset: () => setState(null),
    tryDraft: (body: EvalCaseCreateBody) => {
      setState(null);
      draft.mutate(body, handlers);
    },
    trySaved: (id: string) => {
      setState(null);
      saved.mutate(id, handlers);
    },
  };
}
