/* OrderToggle — "Smart order | Original order" switch for the Files changed tab. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import { s } from "./styles";

export type DiffOrder = "smart" | "original";

export function OrderToggle({
  order,
  onChange,
}: {
  order: DiffOrder;
  onChange: (order: DiffOrder) => void;
}) {
  const t = useTranslations("prReview.smartDiff");
  return (
    <div style={s.toggle} role="group">
      <Button
        kind={order === "smart" ? "secondary" : "ghost"}
        size="sm"
        active={order === "smart"}
        aria-pressed={order === "smart"}
        onClick={() => onChange("smart")}
      >
        {t("smartOrder")}
      </Button>
      <Button
        kind={order === "original" ? "secondary" : "ghost"}
        size="sm"
        active={order === "original"}
        aria-pressed={order === "original"}
        onClick={() => onChange("original")}
      >
        {t("originalOrder")}
      </Button>
    </div>
  );
}
