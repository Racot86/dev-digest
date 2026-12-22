import type { IconName } from "@devdigest/ui";

/** owner/name — mirrors the CiExportInput contract (literal kept local: no runtime shared import). */
export const REPO_PATTERN = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;

export const STEP_KEYS = ["target", "preview", "configure", "install"] as const;

export interface TargetDef {
  key: "gha" | "circle" | "jenkins" | "cli";
  icon: IconName;
  recommended?: boolean;
}

export const TARGETS: readonly TargetDef[] = [
  { key: "gha", icon: "Workflow", recommended: true },
  { key: "circle", icon: "RefreshCw" },
  { key: "jenkins", icon: "Settings" },
  { key: "cli", icon: "Command" },
];

export type PostAs = "github_review" | "pr_comment" | "none";
export const POST_AS: readonly { value: PostAs; labelKey: "githubReview" | "prComment" | "none"; recommended?: boolean }[] = [
  { value: "github_review", labelKey: "githubReview", recommended: true },
  { value: "pr_comment", labelKey: "prComment" },
  { value: "none", labelKey: "none" },
];

export function isPostAs(v: string | null | undefined): v is PostAs {
  return v === "github_review" || v === "pr_comment" || v === "none";
}

export type InstallMethod = "pr" | "zip";
