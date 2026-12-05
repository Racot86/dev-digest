"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button } from "@devdigest/ui";
import type { BlastDegradedReason } from "@devdigest/shared";
import { reasonKey } from "./helpers";
import { s } from "./styles";

interface DegradedBadgeProps {
  reason: BlastDegradedReason | undefined;
  onResync: () => void;
  resyncPending: boolean;
  resyncError: boolean;
}

export function DegradedBadge({ reason, onResync, resyncPending, resyncError }: DegradedBadgeProps) {
  const t = useTranslations("blast");
  return (
    <div style={s.degraded}>
      <Badge icon="AlertTriangle" color="var(--warn)" bg="var(--warn-bg)">
        {t("degradedBadge")}
      </Badge>
      <span style={s.muted}>{t(reasonKey(reason))}</span>
      <Button kind="ghost" size="sm" icon="RefreshCw" disabled={resyncPending} onClick={onResync}>
        {t(resyncPending ? "resyncing" : "resync")}
      </Button>
      {resyncError && (
        <span role="alert" style={{ ...s.muted, color: "var(--danger, var(--warn))" }}>
          {t("resyncFailed")}
        </span>
      )}
    </div>
  );
}
