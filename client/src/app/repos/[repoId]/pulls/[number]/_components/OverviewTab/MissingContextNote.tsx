"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { MissingContext } from "@devdigest/shared";
import { s } from "./styles";

interface MissingContextNoteProps {
  items: MissingContext[];
}

/** Warns that the intent was built without some references the PR links to. */
export function MissingContextNote({ items }: MissingContextNoteProps) {
  const t = useTranslations("prReview.intent.missingContext");
  if (items.length === 0) return null;

  return (
    <div role="note" style={s.missingBox}>
      <p style={s.missingTitle}>
        <Icon.AlertTriangle size={14} style={s.missingIcon} aria-hidden="true" />
        {t("label")}
      </p>
      <p style={s.missingHint}>{t("hint")}</p>
      <ul style={s.missingList}>
        {items.map((m) => (
          <li key={`${m.source}:${m.reason}`}>
            <span className="mono">{m.source}</span> — {t(`reason.${m.reason}`)}
          </li>
        ))}
      </ul>
    </div>
  );
}
