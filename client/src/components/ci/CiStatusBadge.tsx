/* CiStatusBadge — CI run status as text + colour (never colour alone). The
   server sends a free-form string, so unknown values render as plain text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";

const KNOWN = {
  succeeded: { key: "passed", color: "var(--ok)", bg: "var(--ok-bg)" },
  no_findings: { key: "noFindings", color: "var(--text-secondary)", bg: "var(--bg-hover)" },
  blocked: { key: "blocked", color: "var(--warn)", bg: "var(--warn-bg)" },
  failed: { key: "failed", color: "var(--crit)", bg: "var(--crit-bg)" },
  running: { key: "running", color: "var(--accent-text)", bg: "var(--accent-bg)" },
} as const;

type KnownStatus = keyof typeof KNOWN;

function isKnown(s: string): s is KnownStatus {
  return Object.prototype.hasOwnProperty.call(KNOWN, s);
}

export function CiStatusBadge({ status }: { status: string | null | undefined }) {
  const t = useTranslations("ci.status");
  if (!status) return <span style={{ color: "var(--text-muted)", fontSize: 12 }}>—</span>;
  if (!isKnown(status)) return <Badge dot>{status}</Badge>;
  const k = KNOWN[status];
  return (
    <Badge color={k.color} bg={k.bg} dot>
      {t(k.key)}
    </Badge>
  );
}
