"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { s } from "./styles";

/** Always-mounted polite live region so the "not in diff" message is announced. */
export function NotInDiff({ show }: { show: boolean }) {
  const t = useTranslations("brief");
  return (
    <p aria-live="polite" style={show ? s.meta : { ...s.meta, display: "none" }}>
      {show ? t("notInDiff") : ""}
    </p>
  );
}
