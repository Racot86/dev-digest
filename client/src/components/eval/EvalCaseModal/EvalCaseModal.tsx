/* EvalCaseModal — preview (fromFinding) or edit of an eval case. Nothing is sent
   before a Save click; the finding-sourced create body never carries `input`. */
"use client";

import React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Button, IconBtn } from "@devdigest/ui";
import type { EvalCase, EvalCaseDraft, EvalCaseInputSnapshot, EvalCaseStatus, FindingRecord } from "@devdigest/shared";
import { useCreateEvalCase, useEvalCasePreview, usePatchEvalCase } from "@/lib/hooks/eval";
import { useAgent } from "@/lib/hooks/agents";
import { ApiError } from "@/lib/api";
import { CaseFields, NameField } from "./CaseFields";
import { InputPane } from "./InputPane";
import { ExpectedPane } from "./ExpectedPane";
import {
  buildCreateBody, existingCaseIdFrom, fieldErrorsFrom, parseLine, validate,
  type CaseFormState, type FieldErrors, type FieldKey,
} from "./helpers";
import { useDialogA11y } from "./useDialogA11y";
import { s } from "./styles";

export type EvalCaseModalProps =
  | { mode: "fromFinding"; finding: FindingRecord; agentId: string; agentName?: string; onClose: () => void; onExistingCase?: (id: string) => void; onSaved?: (c: EvalCase) => void }
  | { mode: "edit"; evalCase: EvalCase; agentName?: string; onClose: () => void; onSaved?: (c: EvalCase) => void };

const fromDraft = (d: EvalCaseDraft): CaseFormState => ({
  name: d.name, expectation_kind: d.expectation_kind, file: d.file,
  start_line: String(d.start_line), end_line: String(d.end_line),
  severity: d.severity ?? "", category: d.category ?? "", notes: d.notes ?? "",
});
const fromCase = (c: EvalCase): CaseFormState => ({
  name: c.name, expectation_kind: c.expectation_kind ?? "must_find", file: c.file ?? "",
  start_line: c.start_line != null ? String(c.start_line) : "", end_line: c.end_line != null ? String(c.end_line) : "",
  severity: c.severity ?? "", category: c.category ?? "", notes: c.notes ?? "",
});

export function EvalCaseModal(props: EvalCaseModalProps) {
  const t = useTranslations("evalCase");
  const finding = props.mode === "fromFinding" ? props.finding : null;
  const preview = useEvalCasePreview(finding?.id, props.mode === "fromFinding");
  const create = useCreateEvalCase(props.mode === "fromFinding" ? props.agentId : "");
  const patch = usePatchEvalCase();
  // Header subtitle names the agent; resolve it when the caller did not pass it.
  const ownerId = props.mode === "fromFinding" ? props.agentId : props.evalCase.agent_id;
  const agentQ = useAgent(props.agentName ? null : ownerId);
  const agentName = props.agentName ?? agentQ.data?.name;
  const ref = React.useRef<HTMLDivElement>(null);
  useDialogA11y(ref, props.onClose);

  const draft = preview.data;
  const input: EvalCaseInputSnapshot | null = props.mode === "edit" ? props.evalCase.input : draft?.input ?? null;
  const [form, setForm] = React.useState<CaseFormState | null>(props.mode === "edit" ? fromCase(props.evalCase) : null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [banner, setBanner] = React.useState<string | null>(null);
  // Initialise the form once the preview arrives; later refetches must not clobber edits.
  React.useEffect(() => {
    if (draft && !form) setForm(fromDraft(draft));
  }, [draft, form]);

  const resolve = (m: string) => (m.startsWith("errors.") ? t(m) : m);
  const setField = <K extends FieldKey>(k: K, v: CaseFormState[K]) => {
    setForm((f) => (f ? { ...f, [k]: v } : f));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const onFail = (err: unknown) => {
    if (!(err instanceof ApiError)) return setBanner(t("errors.generic"));
    const existing = existingCaseIdFrom(err.details);
    if (err.status === 409 && existing && props.mode === "fromFinding") {
      props.onExistingCase?.(existing);
      return props.onClose();
    }
    if (err.code === "decision_changed") return setBanner(t("errors.decisionChanged"));
    if (err.status === 422) {
      const fe = fieldErrorsFrom(err.details);
      if (Object.keys(fe).length) return setErrors(fe);
    }
    setBanner(err.message || t("errors.generic"));
  };

  const save = (status: EvalCaseStatus) => {
    if (!form) return;
    setBanner(null);
    const v = validate(form);
    setErrors(v);
    if (Object.keys(v).length) return;
    const done = (c: EvalCase) => {
      props.onSaved?.(c);
      props.onClose();
    };
    if (props.mode === "fromFinding") {
      create.mutate(buildCreateBody(props.finding.id, form, status), { onSuccess: done, onError: onFail });
    } else {
      patch.mutate(
        {
          id: props.evalCase.id,
          patch: {
            name: form.name.trim(), expectation_kind: form.expectation_kind, file: form.file,
            start_line: Number(form.start_line), end_line: Number(form.end_line),
            severity: form.severity || null, category: form.category || null, notes: form.notes || null, status,
          },
        },
        { onSuccess: done, onError: onFail },
      );
    }
  };

  const busy = create.isPending || patch.isPending;
  const dismissedFlow = !!finding?.dismissed_at;
  // A draft (from a dismissed finding) must stay confirmable later, not only at creation time.
  const draftFlow = dismissedFlow || (props.mode === "edit" && props.evalCase.status === "draft");
  const previewErr = preview.error instanceof ApiError ? preview.error : null;
  const titleId = "eval-case-title";

  let content: React.ReactNode;
  if (props.mode === "fromFinding" && preview.isLoading) content = <div style={s.notice} role="status">{t("loading")}</div>;
  else if (props.mode === "fromFinding" && preview.isError) {
    content = <div style={s.banner} role="alert">{previewErr?.message || t("errors.previewFailed")}</div>;
  } else if (form && input) {
    const errs = Object.fromEntries(Object.entries(errors).map(([k, m]) => [k, m ? resolve(m) : m]));
    content = (
      <>
        <div style={s.strip}>
          {draft?.head_sha_mismatch && (
            <div style={s.warn} role="alert">
              {t("notices.headMismatch", { pr: draft.pr_head_sha?.slice(0, 7) ?? "?", reviewed: draft.reviewed_head_sha?.slice(0, 7) ?? "?" })}
            </div>
          )}
          {draft && !draft.head_sha_mismatch && draft.reviewed_head_sha == null && (
            <div style={s.warn} role="alert">{t("notices.headUnknown")}</div>
          )}
          {draft?.narrowed_to_file && <div style={s.notice}>{t("notices.narrowed")}</div>}
          {dismissedFlow && <div style={s.notice}>{t("notices.draftConfirm")}</div>}
          {banner && <div style={s.banner} role="alert">{banner}</div>}
        </div>
        <div style={s.panes}>
          <div style={s.paneLeft}>
            <NameField form={form} errors={errs} onChange={setField} />
            <InputPane input={input} file={form.file} start={parseLine(form.start_line)} end={parseLine(form.end_line)} />
          </div>
          <div style={s.paneRight}>
            <ExpectedPane form={form} title={finding?.title ?? form.name} lastOutcome={props.mode === "edit" ? props.evalCase.last_outcome : null}>
              <CaseFields form={form} files={input.files.map((f) => f.path)} errors={errs} onChange={setField} />
            </ExpectedPane>
          </div>
        </div>
      </>
    );
  } else content = null;

  return createPortal(
    <div style={s.overlay}>
      <div style={s.backdrop} onClick={props.onClose} />
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} style={s.dialog}>
        <div style={s.header}>
          <div style={{ flex: 1 }}>
            <div id={titleId} style={s.title}>{t("header.title", { name: form?.name.trim() || t("header.untitled") })}</div>
            <div style={s.subtitle}>{agentName ? t("header.subtitleAgent", { agent: agentName }) : t("header.subtitle")}</div>
          </div>
          <IconBtn icon="X" label={t("close")} onClick={props.onClose} />
        </div>
        <div style={s.body}>{content}</div>
        <div style={s.footer}>
          {props.mode === "fromFinding" && <span style={s.footNote}>{t("header.previewNote")}</span>}
          <Button kind="ghost" onClick={props.onClose}>{t("cancel")}</Button>
          {form && input && (draftFlow ? (
            <>
              <Button kind="secondary" disabled={busy} onClick={() => save("draft")}>{t("saveDraft")}</Button>
              <Button kind="primary" icon="Check" loading={busy} onClick={() => save("active")}>{t("confirmSave")}</Button>
            </>
          ) : (
            <Button kind="primary" icon="Check" loading={busy} onClick={() => save(props.mode === "edit" ? props.evalCase.status : "active")}>
              {t("save")}
            </Button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
