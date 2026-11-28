/* CreateSkillModal — assemble a skill from ACCEPTED conventions. The draft is
   built by the server; name, description and body stay editable until saved.
   Narrowing the selection is what lets one scan produce several skills. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Checkbox, FormField, Modal, TextInput, Textarea } from "@devdigest/ui";
import type { ConventionCandidate, Skill } from "@devdigest/shared";
import { useConventionSkillDraft, useCreateConventionSkill } from "@/lib/hooks/conventions";

export function CreateSkillModal({
  repoId,
  accepted,
  onClose,
  onCreated,
}: {
  repoId: string;
  /** Accepted candidates only — rejected and undecided ones never reach this modal. */
  accepted: ConventionCandidate[];
  onClose: () => void;
  onCreated: (skill: Skill) => void;
}) {
  const t = useTranslations("conventions");
  const buildDraft = useConventionSkillDraft(repoId);
  const create = useCreateConventionSkill(repoId);

  const [selected, setSelected] = React.useState<string[]>(() => accepted.map((c) => c.id));
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [body, setBody] = React.useState("");
  const [dirty, setDirty] = React.useState(false);

  const { mutate: requestDraft } = buildDraft;
  const rebuild = React.useCallback(
    (ids: string[], keepMeta: boolean) => {
      if (ids.length === 0) return;
      requestDraft(ids, {
        onSuccess: (draft) => {
          setBody(draft.body);
          if (!keepMeta) {
            setName(draft.name);
            setDescription(draft.description);
          }
          setDirty(false);
        },
      });
    },
    [requestDraft],
  );

  // First draft on open. Later rebuilds are explicit (selection change / button).
  const opened = React.useRef(false);
  React.useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    rebuild(selected, false);
  }, [rebuild, selected]);

  const toggle = (id: string, on: boolean) => {
    const next = on ? [...selected, id] : selected.filter((x) => x !== id);
    setSelected(next);
    // Hand edits win: only regenerate the body while it is still untouched.
    if (!dirty) rebuild(next, true);
  };

  const canSave =
    selected.length > 0 &&
    name.trim() !== "" &&
    body.trim() !== "" &&
    !create.isPending &&
    !buildDraft.isPending;

  // Closing mid-save would unmount the modal and lose the "created" confirmation.
  const close = create.isPending ? undefined : onClose;

  const save = () =>
    create.mutate(
      { name: name.trim(), description: description.trim(), body, convention_ids: selected },
      { onSuccess: onCreated },
    );

  const error = create.error
    ? `${t("modal.saveFailed")}: ${create.error.message}`
    : buildDraft.error
      ? `${t("modal.draftFailed")}: ${buildDraft.error.message}`
      : null;

  return (
    <Modal
      width={760}
      title={t("modal.title")}
      subtitle={t("modal.subtitle")}
      onClose={close}
      footer={
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ flex: 1, fontSize: 12, color: "var(--text-muted)" }}>
            {t("modal.meta")}
          </span>
          <Button kind="secondary" size="sm" onClick={onClose} disabled={create.isPending}>
            {t("modal.cancel")}
          </Button>
          <Button kind="primary" size="sm" onClick={save} disabled={!canSave}>
            {create.isPending ? t("modal.creating") : t("modal.create")}
          </Button>
        </div>
      }
    >
      <div style={{ padding: "20px 24px 4px" }}>
        <FormField
          label={t("modal.include")}
          right={
            dirty && (
              <Button kind="ghost" size="sm" onClick={() => rebuild(selected, true)}>
                {t("modal.rebuild")}
              </Button>
            )
          }
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {accepted.map((c) => (
              <Checkbox
                key={c.id}
                checked={selected.includes(c.id)}
                onChange={(on) => toggle(c.id, on)}
                label={c.rule}
              />
            ))}
          </div>
        </FormField>

        <FormField label={t("modal.name")} required>
          <TextInput
            value={name}
            onChange={setName}
            mono
            aria-label={t("modal.name")}
            disabled={buildDraft.isPending}
          />
        </FormField>

        <FormField label={t("modal.description")} hint={t("modal.descriptionHint")}>
          <Textarea value={description} onChange={setDescription} rows={3} />
        </FormField>

        <FormField label={t("modal.body")} required>
          {buildDraft.isPending ? (
            // Fields are replaced while a draft request is in flight, so a late
            // answer can never overwrite something typed in the meantime.
            <p style={{ fontSize: 13, color: "var(--text-muted)" }}>{t("modal.building")}</p>
          ) : (
            <Textarea
              value={body}
              onChange={(v) => {
                setBody(v);
                setDirty(true);
              }}
              rows={14}
              mono
            />
          )}
        </FormField>

        {error && (
          <p role="alert" style={{ color: "var(--crit)", fontSize: 13, marginBottom: 16 }}>
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
