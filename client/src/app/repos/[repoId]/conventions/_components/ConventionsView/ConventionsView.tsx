/* ConventionsView — /repos/:repoId/conventions. Run the extractor, review the
   candidates (accept / reject / edit), then build a skill from the accepted ones. */
"use client";

import React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import type { ConventionExtractResult, Skill } from "@devdigest/shared";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import { githubBlobUrl } from "@/lib/github-urls";
import {
  useConventions,
  useExtractConventions,
  useUpdateConvention,
} from "@/lib/hooks/conventions";
import { decisionCounts } from "../../helpers";
import { ConventionCard } from "../ConventionCard";
import { CreateSkillModal } from "../CreateSkillModal";

export function ConventionsView() {
  const t = useTranslations("conventions");
  const { repoId } = useParams<{ repoId: string }>();
  const { activeRepo } = useActiveRepo();
  const repoNotFound = useRepoNotFound(repoId);
  const { data, isLoading, isError, refetch } = useConventions(repoNotFound ? null : repoId);
  const extract = useExtractConventions(repoId);
  const update = useUpdateConvention(repoId);

  const [stats, setStats] = React.useState<ConventionExtractResult["stats"] | null>(null);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [created, setCreated] = React.useState<Skill | null>(null);

  const list = data ?? [];
  const counts = decisionCounts(list);
  const accepted = list.filter((c) => c.status === "accepted");
  const repoName = activeRepo?.full_name ?? t("page.repoFallback");
  const crumb = [{ label: t("page.crumbLab") }, { label: t("page.crumbConventions") }];

  const run = () => {
    setCreated(null);
    extract.mutate(undefined, { onSuccess: (r) => setStats(r.stats) });
  };

  if (repoNotFound) {
    return (
      <AppShell crumb={crumb}>
        <RepoNotFound />
      </AppShell>
    );
  }

  const scanned = list.length > 0;

  const statsLine = stats && (
    <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 12 }}>
      {t("page.stats", {
        sampled: stats.sampled_files,
        proposed: stats.proposed,
        grounded: stats.grounded,
        ungrounded: stats.dropped_ungrounded,
        duplicate: stats.dropped_duplicate,
      })}
      {" · "}
      <span className="mono">{stats.model}</span>
    </p>
  );

  return (
    <AppShell crumb={crumb}>
      {modalOpen && (
        <CreateSkillModal
          repoId={repoId}
          accepted={accepted}
          onClose={() => setModalOpen(false)}
          onCreated={(skill) => {
            setCreated(skill);
            setModalOpen(false);
          }}
        />
      )}

      <div style={{ padding: "24px 32px", maxWidth: 960, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 16, marginBottom: 20 }}>
          <div style={{ flex: 1 }}>
            <h1 style={{ fontSize: 22, fontWeight: 700 }}>
              {t("page.headingPrefix")}
              <span className="mono">{repoName}</span>
            </h1>
            <p style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 4 }}>
              {t("page.subtitle")}
            </p>
          </div>
          {scanned && (
            <Button kind="secondary" size="sm" icon="RefreshCw" loading={extract.isPending} disabled={extract.isPending} onClick={run}>
              {extract.isPending ? t("page.scanning") : t("page.rescan")}
            </Button>
          )}
        </div>

        {extract.isError && (
          <div
            role="alert"
            style={{
              border: "1px solid var(--crit)",
              borderRadius: 8,
              padding: "10px 14px",
              marginBottom: 16,
              fontSize: 13,
            }}
          >
            <strong>{t("page.extractionFailed")}</strong>
            <div style={{ color: "var(--text-secondary)", marginTop: 2 }}>
              {extract.error.message}
            </div>
          </div>
        )}

        {created && (
          <div
            role="status"
            style={{
              border: "1px solid var(--ok)",
              borderRadius: 8,
              padding: "10px 14px",
              marginBottom: 16,
              fontSize: 13,
              display: "flex",
              gap: 12,
              alignItems: "center",
            }}
          >
            <span style={{ flex: 1 }}>{t("page.skillCreated", { name: created.name })}</span>
            <Link href={`/skills/${created.id}?tab=config`} style={{ color: "var(--accent)" }}>
              {t("page.openSkill")}
            </Link>
          </div>
        )}

        {isLoading && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Skeleton height={130} />
            <Skeleton height={130} />
          </div>
        )}

        {isError && <ErrorState body={t("page.loadError")} onRetry={() => refetch()} />}

        {!isLoading && !isError && !scanned && (
          <EmptyState
            icon="ListChecks"
            title={t("page.empty.title")}
            body={t("page.empty.body")}
            cta={extract.isPending ? t("page.scanning") : t("page.empty.cta")}
            onCta={run}
            ctaLoading={extract.isPending}
          />
        )}
        {!scanned && statsLine}

        {scanned && (
          <>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                marginBottom: 12,
                flexWrap: "wrap",
              }}
            >
              <div style={{ flex: 1, fontSize: 13, color: "var(--text-secondary)" }}>
                {t("page.candidateCount", { count: list.length })}
                {" · "}
                {t("page.decided", { accepted: counts.accepted, rejected: counts.rejected })}
              </div>
              <Button
                kind="primary"
                size="sm"
                icon="Sparkles"
                disabled={accepted.length === 0}
                title={accepted.length === 0 ? t("page.createSkillDisabled") : undefined}
                onClick={() => setModalOpen(true)}
              >
                {t("page.createSkill", { count: accepted.length })}
              </Button>
            </div>

            {statsLine}

            {update.isError && (
              <p role="alert" style={{ color: "var(--crit)", fontSize: 13, marginBottom: 12 }}>
                {t("page.updateFailed")}: {update.error.message}
              </p>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {list.map((c) => (
                <ConventionCard
                  key={c.id}
                  candidate={c}
                  evidenceUrl={
                    activeRepo
                      ? githubBlobUrl(
                          activeRepo.full_name,
                          activeRepo.default_branch,
                          c.evidence_path,
                          c.evidence_start_line ?? undefined,
                          c.evidence_end_line ?? undefined,
                        )
                      : undefined
                  }
                  busy={update.isPending && update.variables?.id === c.id}
                  onStatus={(status) => update.mutate({ id: c.id, patch: { status } })}
                  onRule={(rule) => update.mutate({ id: c.id, patch: { rule } })}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
