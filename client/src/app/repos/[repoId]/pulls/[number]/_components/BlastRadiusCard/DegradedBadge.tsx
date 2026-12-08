"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button } from "@devdigest/ui";
import type { BlastDegradedReason } from "@devdigest/shared";
import { canResync, reasonKey } from "./helpers";
import { s } from "./styles";

interface DegradedBadgeProps {
  reason: BlastDegradedReason | undefined;
  onResync: () => void;
  resyncPending: boolean;
  resyncError: boolean;
  /** A re-sync finished (polling ended) and the answer is still degraded. */
  stillDegraded: boolean;
}

export function DegradedBadge({ reason, onResync, resyncPending, resyncError, stillDegraded }: DegradedBadgeProps) {
  const t = useTranslations("blast");
  return (
    <div style={s.degraded}>
      <Badge icon="AlertTriangle" color="var(--warn)" bg="var(--warn-bg)">
        {t("degradedBadge")}
      </Badge>
      <span style={s.muted}>{t(reasonKey(reason))}</span>
      {canResync(reason) && (
        <Button kind="ghost" size="sm" icon="RefreshCw" disabled={resyncPending} onClick={onResync}>
          {t(resyncPending ? "resyncing" : "resync")}
        </Button>
      )}
      {resyncError && (
        <span role="alert" style={s.errorText}>
          {t("resyncFailed")}
        </span>
      )}
      {stillDegraded && !resyncPending && !resyncError && (
        <span role="status" style={s.muted}>
          {t("resyncStillDegraded")}
        </span>
      )}
    </div>
  );
}
