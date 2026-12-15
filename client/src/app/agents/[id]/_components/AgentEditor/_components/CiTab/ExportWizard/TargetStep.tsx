/* TargetStep — step 1: CI target cards (only GitHub Actions selectable) + repository input. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, FormField, Icon, TextInput } from "@devdigest/ui";
import { useRepos } from "@/lib/hooks/core";
import { TARGETS } from "./constants";
import type { TargetError } from "./useExportWizard";

const LIST_ID = "ci-wizard-repos";

function errorText(e: TargetError, repo: string, t: ReturnType<typeof useTranslations>): React.ReactNode {
  if (e.kind === "repo_not_writable") return t("errors.repoNotWritable", { repo });
  if (e.kind === "repo_has_other_agent") return e.message || t("errors.otherAgent", { repo });
  if (e.kind === "github_token_missing") {
    return (
      <>
        {t("errors.tokenMissing")} <Link href="/settings/api-keys" style={{ color: "var(--accent-text)" }}>{t("errors.tokenMissingLink")}</Link>
      </>
    );
  }
  return e.message || t("errors.generic");
}

export function TargetStep({
  repo,
  onRepo,
  repoValid,
  error,
}: {
  repo: string;
  onRepo: (v: string) => void;
  repoValid: boolean;
  error: TargetError | null;
}) {
  const t = useTranslations("ci.wizard");
  const { data: repos } = useRepos();
  const showInvalid = repo.length > 0 && !repoValid;
  return (
    <div>
      <div role="radiogroup" aria-label={t("targetsLabel")} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        {TARGETS.map((tg) => {
          const enabled = tg.key === "gha";
          const I = Icon[tg.icon];
          return (
            <button
              key={tg.key}
              type="button"
              role="radio"
              aria-checked={enabled}
              aria-disabled={enabled ? undefined : "true"}
              style={{
                textAlign: "left",
                padding: 16,
                borderRadius: 10,
                background: "var(--bg-surface)",
                border: `1.5px solid ${enabled ? "var(--accent)" : "var(--border)"}`,
                cursor: enabled ? "default" : "not-allowed",
                opacity: enabled ? 1 : 0.6,
                color: "inherit",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 34, height: 34, borderRadius: 8, background: "var(--bg-elevated)", display: "grid", placeItems: "center", color: enabled ? "var(--accent)" : "var(--text-secondary)" }}>
                  <I size={18} />
                </div>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{t(`targets.${tg.key}`)}</span>
                <span style={{ marginLeft: "auto" }}>
                  {tg.recommended ? (
                    <Badge color="var(--accent-text)" bg="var(--accent-bg)">{t("recommended")}</Badge>
                  ) : (
                    <Badge color="var(--text-muted)">{t("comingSoon")}</Badge>
                  )}
                </span>
              </div>
              <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "8px 0 0" }}>{t(`targets.${tg.key}Desc`)}</p>
            </button>
          );
        })}
      </div>
      <div style={{ marginTop: 22 }}>
        <FormField label={t("repoLabel")} required hint={showInvalid ? t("repoInvalid") : t("repoHint")}>
          <TextInput
            mono
            value={repo}
            onChange={onRepo}
            placeholder={t("repoPlaceholder")}
            aria-label={t("repoLabel")}
            aria-invalid={showInvalid || !!error}
            list={LIST_ID}
            autoComplete="off"
            spellCheck={false}
          />
        </FormField>
        <datalist id={LIST_ID}>
          {(repos ?? []).map((r) => (
            <option key={r.id} value={r.full_name} />
          ))}
        </datalist>
        {error && (
          <div role="alert" style={{ fontSize: 12.5, color: "var(--crit)", marginTop: -8 }}>
            {errorText(error, repo, t)}
          </div>
        )}
      </div>
    </div>
  );
}
