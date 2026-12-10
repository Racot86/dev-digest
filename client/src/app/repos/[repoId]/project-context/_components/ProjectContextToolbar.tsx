/* ProjectContextToolbar — Download (selected document as a .md file) and
   Reindex (re-run server discovery). Download is disabled until a document is
   selected and its text has loaded. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import { useDocument, useReindexProjectContext } from "@/lib/hooks/projectContext";
import type { DiscoveredDocument } from "@devdigest/shared";

/** Trigger a browser download of `text` as `filename` via a temporary <a download>. */
function downloadText(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke on the next tick: some browsers start the download asynchronously.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function ProjectContextToolbar({
  repoId,
  doc,
}: {
  repoId: string;
  doc: DiscoveredDocument | null;
}) {
  const t = useTranslations("projectContext");
  // Same query key as the panel's, so this is served from the cache.
  const { data } = useDocument(repoId, doc?.path);
  const reindex = useReindexProjectContext(repoId);

  const canDownload = !!doc && typeof data?.text === "string";
  const handleDownload = () => {
    if (!doc || typeof data?.text !== "string") return;
    const base = doc.path.slice(doc.path.lastIndexOf("/") + 1);
    downloadText(base.toLowerCase().endsWith(".md") ? base : `${base}.md`, data.text);
  };

  const errorMsg = reindex.error instanceof Error ? reindex.error.message : String(reindex.error ?? "");

  return (
    <div role="toolbar" aria-label={t("toolbar.label")} style={s.bar}>
      {reindex.isError && (
        <span role="alert" style={s.error}>
          {t("toolbar.reindexError", { message: errorMsg })}
        </span>
      )}
      <Button size="sm" onClick={handleDownload} disabled={!canDownload}>
        {t("toolbar.download")}
      </Button>
      <Button
        size="sm"
        kind="primary"
        onClick={() => reindex.mutate()}
        loading={reindex.isPending}
      >
        {reindex.isPending ? t("toolbar.reindexing") : t("toolbar.reindex")}
      </Button>
    </div>
  );
}

const s = {
  bar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 8,
    padding: "10px 24px",
    borderBottom: "1px solid var(--border)",
  } satisfies React.CSSProperties,
  error: {
    fontSize: 12,
    color: "var(--crit)",
    marginRight: "auto",
  } satisfies React.CSSProperties,
};
