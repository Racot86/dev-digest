/* CaseFields — the AC-12 editable fields. Native controls so aria-invalid /
   aria-describedby reach the element (vendored inputs forward neither). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { CATEGORIES, KINDS, SEVERITIES } from "./constants";
import type { CaseFormState, FieldErrors, FieldKey } from "./helpers";
import { s } from "./styles";

function Field({ id, label, error, required, children }: { id: string; label: string; error?: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div style={s.field}>
      <div>
        <label htmlFor={id} style={s.label}>{label}</label>
        {required && <span aria-hidden="true" style={s.req}>*</span>}
      </div>
      {children}
      {error && <span id={`${id}-err`} style={s.error}>{error}</span>}
    </div>
  );
}

type FieldsProps = {
  form: CaseFormState;
  errors: FieldErrors;
  files: string[];
  onChange: <K extends FieldKey>(key: K, value: CaseFormState[K]) => void;
};

function useA11y(errors: FieldErrors) {
  return (k: FieldKey, id: string) => ({
    id,
    "aria-invalid": errors[k] ? true : undefined,
    "aria-describedby": errors[k] ? `${id}-err` : undefined,
    style: s.control(!!errors[k]),
  });
}

/** Name input (left pane); monospace value. */
export function NameField({ form, errors, onChange }: Omit<FieldsProps, "files">) {
  const t = useTranslations("evalCase");
  const a11y = useA11y(errors);
  const props = a11y("name", "ec-name");
  return (
    <Field id="ec-name" label={t("fields.name")} error={errors.name} required>
      <input {...props} style={{ ...props.style, ...s.mono }} value={form.name} onChange={(e) => onChange("name", e.target.value)} />
    </Field>
  );
}

export function CaseFields({ form, errors, files, onChange }: FieldsProps) {
  const t = useTranslations("evalCase");
  const a11y = useA11y(errors);
  const opts = (vals: readonly string[]) => vals.map((v) => <option key={v} value={v}>{v}</option>);
  return (
    <>
      <div style={s.grid}>
        <Field id="ec-kind" label={t("fields.kind")} error={errors.expectation_kind}>
          <select {...a11y("expectation_kind", "ec-kind")} value={form.expectation_kind}
            onChange={(e) => onChange("expectation_kind", e.target.value as CaseFormState["expectation_kind"])}>
            {opts(KINDS)}
          </select>
        </Field>
        <Field id="ec-file" label={t("fields.file")} error={errors.file}>
          <select {...a11y("file", "ec-file")} value={form.file} onChange={(e) => onChange("file", e.target.value)}>
            {opts(files.includes(form.file) ? files : [form.file, ...files])}
          </select>
        </Field>
        <Field id="ec-start" label={t("fields.startLine")} error={errors.start_line}>
          <input {...a11y("start_line", "ec-start")} type="number" min={1} value={form.start_line}
            onChange={(e) => onChange("start_line", e.target.value)} />
        </Field>
        <Field id="ec-end" label={t("fields.endLine")} error={errors.end_line}>
          <input {...a11y("end_line", "ec-end")} type="number" min={1} value={form.end_line}
            onChange={(e) => onChange("end_line", e.target.value)} />
        </Field>
        <Field id="ec-sev" label={t("fields.severity")} error={errors.severity}>
          <select {...a11y("severity", "ec-sev")} value={form.severity}
            onChange={(e) => onChange("severity", e.target.value as CaseFormState["severity"])}>
            <option value="">{t("fields.none")}</option>
            {opts(SEVERITIES)}
          </select>
        </Field>
        <Field id="ec-cat" label={t("fields.category")} error={errors.category}>
          <select {...a11y("category", "ec-cat")} value={form.category}
            onChange={(e) => onChange("category", e.target.value as CaseFormState["category"])}>
            <option value="">{t("fields.none")}</option>
            {opts(CATEGORIES)}
          </select>
        </Field>
      </div>
      <Field id="ec-notes" label={t("fields.notes")} error={errors.notes}>
        <textarea {...a11y("notes", "ec-notes")} rows={2} value={form.notes} onChange={(e) => onChange("notes", e.target.value)} />
      </Field>
    </>
  );
}
