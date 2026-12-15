/* RunDetailDrawer — heavy run detail, fetched only while open. Focus trap + Esc. */
"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { Drawer } from "@devdigest/ui";
import { useEvalRunDetail } from "@/lib/hooks/eval";
import { RunStatusBadge } from "../RunStatusBadge";
import { CaseResultRow } from "./CaseResultRow";
import { useDialogKeys } from "./useDialogKeys";

export function RunDetailDrawer({ runId, onClose }: { runId: string; onClose: () => void }) {
  const t = useTranslations("eval.drawer");
  const ref = useRef<HTMLDivElement>(null);
  const { data, isLoading, isError } = useEvalRunDetail(runId, true);
  useDialogKeys(ref, onClose);

  const errored = data ? data.results.filter((r) => r.errored).length : 0;
  const scored = data ? data.results.length - errored : 0;
  return (
    <div ref={ref}>
      <Drawer
        title={t("title")}
        subtitle={data ? <RunStatusBadge run={data} /> : undefined}
        onClose={onClose}
      >
        {isLoading ? <p>{t("loading")}</p> : null}
        {isError ? <p role="alert">{t("error")}</p> : null}
        {data ? (
          <>
            {errored > 0 ? (
              <div role="status" style={{ padding: 10, marginBottom: 12, borderRadius: 6, background: "var(--warn-bg)", color: "var(--warn)" }}>
                {t("partial", { scored, errored })}
              </div>
            ) : null}
            {data.results.length === 0 ? <p>{t("noResults")}</p> : null}
            <ul style={{ margin: 0, padding: 0 }}>
              {data.results.map((r) => (
                <CaseResultRow key={r.frozen_case_id} result={r} />
              ))}
            </ul>
          </>
        ) : null}
      </Drawer>
    </div>
  );
}
