/* ContextBudgetWarning — shown on the agent/skill Context tabs when the attached
   documents together exceed the soft token budget of the injected
   `## Project context` section. Attached paths missing from the discovery list
   count as 0 tokens. Renders nothing at or below the budget. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
// Runtime value: import the contract file directly — the `@devdigest/shared`
// barrel re-exports with `.js` extensions and breaks the Next build (INSIGHTS).
import { PROJECT_CONTEXT_TOKEN_BUDGET } from "@/vendor/shared/contracts/project-context";
import type { DiscoveredDocument } from "@devdigest/shared";

/** Sum of estimated tokens of the attached paths found in the discovery list. */
export function attachedTokens(
  attachedPaths: readonly string[],
  documents: readonly DiscoveredDocument[],
): number {
  const byPath = new Map(documents.map((d) => [d.path, d.estimated_tokens]));
  return attachedPaths.reduce((sum, p) => sum + (byPath.get(p) ?? 0), 0);
}

export function ContextBudgetWarning({
  attachedPaths,
  documents,
}: {
  attachedPaths: readonly string[];
  documents: readonly DiscoveredDocument[];
}) {
  const t = useTranslations("projectContext");
  const tokens = attachedTokens(attachedPaths, documents);
  if (tokens <= PROJECT_CONTEXT_TOKEN_BUDGET) return null;

  return (
    <p
      role="alert"
      style={{
        fontSize: 12,
        color: "var(--warn)",
        background: "var(--warn-bg)",
        padding: "6px 10px",
        borderRadius: 5,
        lineHeight: 1.4,
        marginBottom: 10,
      }}
    >
      {t("budget.warning", {
        tokens: tokens.toLocaleString("en-US"),
        budget: PROJECT_CONTEXT_TOKEN_BUDGET.toLocaleString("en-US"),
      })}
    </p>
  );
}
