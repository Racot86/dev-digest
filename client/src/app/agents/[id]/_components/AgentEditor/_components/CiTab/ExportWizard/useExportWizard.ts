/* useExportWizard — all wizard state + the API calls (Target → Preview → Configure → Install).
   Preview is requested when leaving Target and again whenever a Configure value changes (AC-15). */
"use client";

import React from "react";
import type { CiExportInputBody, CiFile, CiInstallation } from "@devdigest/shared";
import { useQueryClient } from "@tanstack/react-query";
import { ciKeys, downloadCiZip, useCiExport, useCiPreview, type CiResult } from "@/lib/hooks/ci";
import type { ApiError } from "@/lib/api";
import { REPO_PATTERN, isPostAs, type InstallMethod, type PostAs } from "./constants";
import { isWorkflowFile } from "./helpers";

export type TargetError =
  | { kind: "repo_not_writable" | "repo_has_other_agent" | "generic"; message: string }
  | { kind: "github_token_missing"; message: string };

export type InstallState =
  | { kind: "idle" }
  | { kind: "pending" }
  | { kind: "done"; prUrl: string | null }
  | { kind: "error"; message: string };

function mapTargetError(e: ApiError): TargetError {
  if (e.code === "repo_not_writable") return { kind: "repo_not_writable", message: e.message };
  if (e.code === "github_token_missing") return { kind: "github_token_missing", message: e.message };
  if (e.code === "repo_has_other_agent") return { kind: "repo_has_other_agent", message: e.message };
  return { kind: "generic", message: e.message };
}

export function useExportWizard(agentId: string, from: CiInstallation | null) {
  const preview = useCiPreview();
  const exportPr = useCiExport();
  const qc = useQueryClient();
  const requestId = React.useRef(0);

  const [step, setStep] = React.useState(0);
  const [repo, setRepoState] = React.useState(from?.repo ?? "");
  const [postAs, setPostAsState] = React.useState<PostAs>(isPostAs(from?.post_as) ? from.post_as : "github_review");
  const [reopened, setReopenedState] = React.useState(!!from?.triggers?.includes("reopened"));
  const [files, setFiles] = React.useState<CiFile[]>([]);
  const [notices, setNotices] = React.useState<string[]>([]);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [workflowEdit, setWorkflowEdit] = React.useState<string | null>(null);
  const [editsReplaced, setEditsReplaced] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [previewFailed, setPreviewFailed] = React.useState(false);
  const [targetError, setTargetError] = React.useState<TargetError | null>(null);
  const [method, setMethod] = React.useState<InstallMethod | null>(null);
  const [install, setInstall] = React.useState<InstallState>({ kind: "idle" });

  const repoValid = REPO_PATTERN.test(repo);

  const input = (over: { postAs?: PostAs; reopened?: boolean; withEdit?: boolean; action?: "open_pr" | "files" }): CiExportInputBody => {
    const edit = over.withEdit ? workflowEdit : null;
    return {
      repo,
      target: "gha",
      action: over.action ?? "open_pr",
      post_as: over.postAs ?? postAs,
      triggers: ["opened", "synchronize", ...((over.reopened ?? reopened) ? (["reopened"] as const) : [])],
      ...(edit != null ? { workflow_override: edit } : {}),
    };
  };

  /** Runs a preview; ignores stale answers. Returns whether it succeeded. */
  const loadPreview = async (over: { postAs?: PostAs; reopened?: boolean }): Promise<boolean> => {
    const id = ++requestId.current;
    setLoading(true);
    const res = await preview.mutateAsync({ agentId, input: input(over) });
    if (id !== requestId.current) return false;
    setLoading(false);
    if (!res.ok) {
      setPreviewFailed(true);
      setTargetError(mapTargetError(res.error));
      return false;
    }
    setPreviewFailed(false);
    setTargetError(null);
    setFiles(res.data.files);
    setNotices(res.data.notices);
    setSelected((cur) => (cur && res.data.files.some((f) => f.path === cur) ? cur : (res.data.files.find(isWorkflowFile)?.path ?? res.data.files[0]?.path ?? null)));
    return true;
  };

  const next = async () => {
    if (step === 0) {
      setTargetError(null);
      if (await loadPreview({})) setStep(1);
      return;
    }
    setStep((n) => Math.min(3, n + 1));
  };

  /** A Configure change regenerates the workflow; hand edits are discarded with a notice. */
  const reconfigure = (over: { postAs?: PostAs; reopened?: boolean }) => {
    if (workflowEdit != null) {
      setWorkflowEdit(null);
      setEditsReplaced(true);
    }
    void loadPreview(over);
  };
  const setPostAs = (v: PostAs) => {
    setPostAsState(v);
    reconfigure({ postAs: v });
  };
  const setReopened = (v: boolean) => {
    setReopenedState(v);
    reconfigure({ reopened: v });
  };
  const setRepo = (v: string) => {
    setRepoState(v);
    setTargetError(null);
  };

  const runInstall = async () => {
    if (!method) return;
    setInstall({ kind: "pending" });
    if (method === "zip") {
      const res: CiResult<void> = await downloadCiZip(agentId, input({ withEdit: true, action: "files" }));
      // The server upserts an installation row for zip exports; refresh the CI tab list.
      if (res.ok) void qc.invalidateQueries({ queryKey: ciKeys.all });
      setInstall(res.ok ? { kind: "done", prUrl: null } : { kind: "error", message: res.error.message });
      return;
    }
    const res = await exportPr.mutateAsync({ agentId, input: input({ withEdit: true }) });
    setInstall(res.ok ? { kind: "done", prUrl: res.data.pr_url } : { kind: "error", message: res.error.message });
  };

  const editWorkflow = (v: string) => {
    setWorkflowEdit(v);
    setEditsReplaced(false);
  };

  return {
    step, setStep, next, repo, setRepo, repoValid, postAs, setPostAs, reopened, setReopened,
    files, notices, selected, setSelected, workflowEdit, editWorkflow, editsReplaced,
    loading, previewFailed, targetError, method, setMethod, install, runInstall,
  };
}
