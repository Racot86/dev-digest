/* ExportWizard — "Export to CI" modal: Target → Preview → Configure → Install
   (AC-1…AC-19). Design: docs/designs/l07/screen_export.jsx. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ExportWizardSteps, Modal } from "@devdigest/ui";
import type { Agent, CiInstallation } from "@devdigest/shared";
import { STEP_KEYS } from "./constants";
import { ConfigureStep } from "./ConfigureStep";
import { InstallStep } from "./InstallStep";
import { PreviewStep } from "./PreviewStep";
import { TargetStep } from "./TargetStep";
import { useExportWizard } from "./useExportWizard";
import { useFocusTrap } from "./useFocusTrap";

export function ExportWizard({ agent, from, onClose }: { agent: Agent; from: CiInstallation | null; onClose: () => void }) {
  const t = useTranslations("ci.wizard");
  const w = useExportWizard(agent.id, from);
  const trap = useFocusTrap(onClose);
  const labels = STEP_KEYS.map((k) => t(`steps.${k}`));
  const last = w.step === 3;
  const finished = w.install.kind === "done";

  const footer = (
    <div style={{ display: "flex", alignItems: "center" }}>
      {w.step > 0 && !finished && (
        <Button kind="ghost" icon="ChevronLeft" onClick={() => w.setStep(w.step - 1)} disabled={w.install.kind === "pending"}>
          {t("back")}
        </Button>
      )}
      <div style={{ marginLeft: "auto" }}>
        {!last ? (
          <Button
            kind="primary"
            iconRight="ArrowRight"
            onClick={() => void w.next()}
            disabled={(w.step === 0 && !w.repoValid) || w.loading || (w.step === 1 && w.files.length === 0)}
            loading={w.step === 0 && w.loading}
          >
            {w.step === 0 && w.loading ? t("checking") : t("continue")}
          </Button>
        ) : finished ? (
          <Button kind="primary" icon="Check" onClick={onClose}>
            {t("done")}
          </Button>
        ) : (
          <Button kind="primary" icon="Check" onClick={() => void w.runInstall()} disabled={!w.method || w.install.kind === "pending"} loading={w.install.kind === "pending"}>
            {w.install.kind === "pending" ? t("installing") : t("install")}
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <Modal width={720} title={t("title")} subtitle={t("subtitle", { agentName: agent.name })} onClose={onClose} footer={footer}>
      <div ref={trap}>
        <div style={{ padding: "18px 20px", borderBottom: "1px solid var(--border)" }}>
          <ExportWizardSteps step={w.step} labels={labels} />
        </div>
        <div style={{ padding: 20 }}>
          {w.step === 0 && <TargetStep repo={w.repo} onRepo={w.setRepo} repoValid={w.repoValid} error={w.targetError} />}
          {w.step === 1 && (
            <PreviewStep
              files={w.files}
              notices={w.notices}
              selected={w.selected}
              onSelect={w.setSelected}
              loading={w.loading}
              failed={w.previewFailed}
              workflowText={w.workflowEdit}
              onEditWorkflow={w.editWorkflow}
            />
          )}
          {w.step === 2 && (
            <ConfigureStep
              agent={agent}
              reopened={w.reopened}
              onReopened={w.setReopened}
              postAs={w.postAs}
              onPostAs={w.setPostAs}
              editsReplaced={w.editsReplaced}
              busy={w.loading}
            />
          )}
          {w.step === 3 && (
            <InstallStep repo={w.repo} fileCount={w.files.length} method={w.method} onMethod={w.setMethod} state={w.install} onRetry={() => void w.runInstall()} />
          )}
        </div>
      </div>
    </Modal>
  );
}
