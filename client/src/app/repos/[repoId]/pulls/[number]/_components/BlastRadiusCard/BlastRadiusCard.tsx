"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Card, Button, SectionLabel, Skeleton } from "@devdigest/ui";
import { useBlastRadius } from "@/lib/hooks/blast";
import { useResyncRepoIntel } from "@/lib/hooks/repo-intel";
import { BlastRadiusView } from "./BlastRadiusView";
import { BLAST_POLL_MAX_MS } from "./constants";
import { s } from "./styles";

interface BlastRadiusCardProps {
  prId: string;
  repoId: string;
  repoFullName: string | null;
  headSha: string | null;
}

export function BlastRadiusCard({ prId, repoId, repoFullName, headSha }: BlastRadiusCardProps) {
  const t = useTranslations("blast");
  // After a re-sync, poll while the answer is still degraded — bounded by BLAST_POLL_MAX_MS.
  const [poll, setPoll] = React.useState(false);
  const { data, isLoading, isError, refetch } = useBlastRadius(prId, { poll });
  const resync = useResyncRepoIntel(repoId);

  React.useEffect(() => {
    if (!poll) return;
    const id = setTimeout(() => setPoll(false), BLAST_POLL_MAX_MS);
    return () => clearTimeout(id);
  }, [poll]);

  React.useEffect(() => {
    if (poll && data && data.degraded !== true) setPoll(false);
  }, [poll, data]);

  const onResync = () =>
    resync.mutate(undefined, {
      onSuccess: () => {
        setPoll(true);
        void refetch();
      },
    });

  return (
    <Card pad style={{ marginBottom: 0 }}>
      {isLoading ? (
        <div role="status" style={s.skeleton}>
          <SectionLabel icon="Zap">{t("title")}</SectionLabel>
          <span style={s.text}>{t("loading")}</span>
          <Skeleton height={14} width="60%" />
          <Skeleton height={14} width="80%" />
        </div>
      ) : isError || !data ? (
        <div role="alert" style={s.skeleton}>
          <SectionLabel icon="Zap">{t("title")}</SectionLabel>
          <p style={s.text}>{t("error")}</p>
          <div>
            <Button kind="ghost" size="sm" icon="RefreshCw" onClick={() => void refetch()}>
              {t("retry")}
            </Button>
          </div>
        </div>
      ) : (
        <BlastRadiusView
          data={data}
          repoFullName={repoFullName}
          headSha={headSha}
          onResync={onResync}
          resyncPending={resync.isPending || poll}
          resyncError={resync.isError}
        />
      )}
    </Card>
  );
}
