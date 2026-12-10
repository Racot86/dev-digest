"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Card, SectionLabel } from "@devdigest/ui";
import type { PrFile } from "@devdigest/shared";
import { useBrief } from "@/lib/hooks/brief";
import { NotInDiff } from "./NotInDiff";
import { useOpenRef } from "./useOpenRef";
import { s } from "./styles";

interface FocusListProps {
  prId: string;
  files: PrFile[];
  onOpenInDiff: (file: string, line: number | null) => void;
}

export function FocusList({ prId, files, onOpenInDiff }: FocusListProps) {
  const t = useTranslations("brief");
  const { data } = useBrief(prId);
  const { open, notInDiff } = useOpenRef(files, onOpenInDiff);
  const items = data?.brief?.review_focus;
  if (!items || items.length === 0) return null;
  return (
    <Card pad style={{ marginBottom: 0 }}>
      <SectionLabel icon="Eye" right={<Badge>{items.length}</Badge>}>
        {t("focus.heading")}
      </SectionLabel>
      <ol style={s.focusList}>
        {items.map((it) => (
          <li key={`${it.file}:${it.line}:${it.reason}`} style={s.focusItem}>
            <button
              type="button"
              style={s.focusBtn}
              aria-label={t("focus.itemAria", { file: it.file, line: it.line })}
              onClick={() => open(it.file, it.line)}
            >
              <span style={s.focusLoc}>
                {it.file}:{it.line}
              </span>
              {" — "}
              {it.reason}
            </button>
          </li>
        ))}
      </ol>
      <NotInDiff show={notInDiff} />
    </Card>
  );
}
