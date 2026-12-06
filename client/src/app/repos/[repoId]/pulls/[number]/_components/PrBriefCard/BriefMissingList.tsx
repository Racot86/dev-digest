"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { BriefMissingContext } from "@devdigest/shared";
import { missingLabelKey } from "./helpers";
import { s } from "./styles";

export function BriefMissingList({ items }: { items: readonly BriefMissingContext[] }) {
  const t = useTranslations("brief");
  if (items.length === 0) return null;
  return (
    <div style={s.note}>
      <p style={s.missingTitle}>{t("missing.heading")}</p>
      <ul style={s.missingList}>
        {items.map((m) => {
          const key = missingLabelKey(m.source);
          return (
            <li key={`${m.source}:${m.reason}`}>
              {key ? t(`missing.source.${key}`) : m.source}: {t(`missing.reason.${m.reason}`)}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
