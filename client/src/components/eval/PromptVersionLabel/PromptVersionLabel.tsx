/* PromptVersionLabel — the run's prompt version, monospace; an optional short label keeps the full version in the tooltip. */
"use client";

import { useTranslations } from "next-intl";

export function PromptVersionLabel({ version, label }: { version: string; label?: string }) {
  const t = useTranslations("eval.promptVersion");
  return (
    <span className="mono" title={t("title", { version })} style={{ color: "var(--accent-text)" }}>
      {label ?? version}
    </span>
  );
}
