"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import { s } from "./styles";

export type BlastView = "tree" | "graph";

const VIEWS: readonly BlastView[] = ["tree", "graph"];

/** "Tree | Graph" segmented switch (same look as the Files tab's OrderToggle). */
export function ViewToggle({ view, onChange }: { view: BlastView; onChange: (v: BlastView) => void }) {
  const t = useTranslations("blast");
  return (
    <div style={s.toggle} role="group" aria-label={t("viewLabel")}>
      {VIEWS.map((v) => (
        <Button
          key={v}
          kind={view === v ? "secondary" : "ghost"}
          size="sm"
          active={view === v}
          aria-pressed={view === v}
          onClick={() => onChange(v)}
        >
          {t(`view.${v}`)}
        </Button>
      ))}
    </div>
  );
}
