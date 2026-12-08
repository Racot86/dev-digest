/* PromptVersionLabel — the run's prompt version, monospace. */
"use client";

import { useTranslations } from "next-intl";

export function PromptVersionLabel({ version }: { version: string }) {
  const t = useTranslations("eval.promptVersion");
  return (
    <span className="mono" title={t("title", { version })} style={{ color: "var(--accent-text)" }}>
      {version}
    </span>
  );
}
