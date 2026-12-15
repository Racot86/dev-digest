/* InstallStep — step 4: choose "Open a PR" or "Download as zip"; shows the PR
   link (SafeGithubLink) or GitHub's failure reason with Retry. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon } from "@devdigest/ui";
import { SafeGithubLink } from "@/components/ci";
import type { InstallMethod } from "./constants";
import type { InstallState } from "./useExportWizard";

const card = (on: boolean, accent: boolean): React.CSSProperties => ({
  width: "100%",
  textAlign: "left",
  padding: accent ? 18 : 16,
  borderRadius: 10,
  border: on ? "1.5px solid var(--accent)" : "1px solid var(--border-strong)",
  background: on || accent ? "var(--accent-bg)" : "var(--bg-surface)",
  cursor: "pointer",
  marginBottom: 12,
  color: "inherit",
});

export function InstallStep({
  repo,
  fileCount,
  method,
  onMethod,
  state,
  onRetry,
}: {
  repo: string;
  fileCount: number;
  method: InstallMethod | null;
  onMethod: (m: InstallMethod) => void;
  state: InstallState;
  onRetry: () => void;
}) {
  const t = useTranslations("ci.wizard");
  const locked = state.kind === "pending" || state.kind === "done";
  return (
    <div style={{ maxWidth: 600 }}>
      <div role="radiogroup" aria-label={t("installMethod")}>
        <button type="button" role="radio" aria-checked={method === "pr"} disabled={locked} onClick={() => onMethod("pr")} style={card(method === "pr", false)}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
            <Icon.GitPullRequest size={18} style={{ color: "var(--accent)" }} />
            <span style={{ fontSize: 14, fontWeight: 700 }}>{t("installCardTitle")}</span>
            <span style={{ marginLeft: "auto" }}>
              <Badge color="var(--accent-text)" bg="var(--bg-elevated)">{t("recommended")}</Badge>
            </span>
          </div>
          <p style={{ fontSize: 12.5, color: "var(--text-secondary)", lineHeight: 1.5, margin: 0 }}>
            {t("installCardBody", { repo, count: fileCount })}
          </p>
        </button>
        <button type="button" role="radio" aria-checked={method === "zip"} disabled={locked} onClick={() => onMethod("zip")} style={card(method === "zip", false)}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Icon.Copy size={16} style={{ color: "var(--text-secondary)" }} />
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>{t("zipTitle")}</span>
            <span style={{ marginLeft: "auto", fontSize: 11.5, color: "var(--text-muted)" }}>{t("zipHint")}</span>
          </div>
        </button>
      </div>
      {!method && state.kind === "idle" && <p style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("chooseMethod")}</p>}
      <div aria-live="polite">
        {state.kind === "done" && (
          <div role="status" style={{ padding: "10px 13px", borderRadius: 8, border: "1px solid var(--ok)", background: "var(--ok-bg)", fontSize: 13 }}>
            {state.prUrl ? (
              <>
                {t("prOpened")}:{" "}
                <SafeGithubLink href={state.prUrl}>{state.prUrl}</SafeGithubLink>
              </>
            ) : (
              t("zipDownloaded")
            )}
          </div>
        )}
        {state.kind === "error" && (
          <div role="alert" style={{ padding: "10px 13px", borderRadius: 8, border: "1px solid var(--crit)", background: "var(--crit-bg)", fontSize: 13 }}>
            <div style={{ marginBottom: 8 }}>{t("errors.installFailed", { message: state.message })}</div>
            <Button kind="secondary" size="sm" icon="RefreshCw" onClick={onRetry}>
              {t("retry")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
