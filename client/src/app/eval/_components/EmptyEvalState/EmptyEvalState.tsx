/* EmptyEvalState — shown when the workspace has no eval cases (AC-52). */
"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";

export function EmptyEvalState() {
  const t = useTranslations("eval.dashboardPage");
  return (
    <div style={{ padding: 40, textAlign: "center", border: "1px dashed var(--border)", borderRadius: 8 }}>
      <h2 style={{ fontSize: 16, fontWeight: 700, margin: "0 0 8px" }}>{t("emptyTitle")}</h2>
      <p style={{ color: "var(--text-muted)", margin: "0 0 16px" }}>{t("emptyBody")}</p>
      <Link href="/agents">
        <Button kind="primary" size="sm">{t("emptyCta")}</Button>
      </Link>
    </div>
  );
}
