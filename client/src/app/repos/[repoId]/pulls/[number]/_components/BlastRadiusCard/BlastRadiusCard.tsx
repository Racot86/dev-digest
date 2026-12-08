"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Card, Button, SectionLabel, Skeleton } from "@devdigest/ui";
import { useQueryClient } from "@tanstack/react-query";
import { isCurableDegraded, useBlastRadius, usePrHistory } from "@/lib/hooks/blast";
import { useResyncRepoIntel } from "@/lib/hooks/repo-intel";
import { BlastRadiusView } from "./BlastRadiusView";
import { PriorPrsAccordion } from "./PriorPrsAccordion";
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
  const qc = useQueryClient();
  const [poll, setPoll] = React.useState(false);
  // True once a re-sync was started; with the answer still degraded after polling ends, a message is shown.
  const [resynced, setResynced] = React.useState(false);
  const { data, isLoading, isError, refetch } = useBlastRadius(prId, { poll });
  // Polling is over once the answer is healthy or no re-index could cure its reason —
  // derived from the data (the hook's refetchInterval applies the same rule).
  const polling = poll && isCurableDegraded(data);
  const history = usePrHistory(prId, true);
  const resync = useResyncRepoIntel(repoId);

  React.useEffect(() => {
    if (!poll) return;
    const id = setTimeout(() => setPoll(false), BLAST_POLL_MAX_MS);
    return () => clearTimeout(id);
  }, [poll]);

  const onResync = () =>
    resync.mutate(undefined, {
      onSuccess: () => {
        setResynced(true);
        setPoll(true);
        void qc.invalidateQueries({ queryKey: ["blast"] });
        void qc.invalidateQueries({ queryKey: ["pr-history", prId] });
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
          resyncPending={resync.isPending || polling}
          resyncError={resync.isError}
          stillDegraded={resynced && !polling && data.degraded === true}
        />
      )}
      {!isLoading && !isError && data && (
        <PriorPrsAccordion
          items={history.isError ? [] : (history.data?.history ?? [])}
          loading={history.isLoading}
          repoFullName={repoFullName}
        />
      )}
    </Card>
  );
}
