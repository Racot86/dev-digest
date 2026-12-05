/* ConfirmModal — confirmation for a destructive action: title, one sentence,
   Cancel + a danger button; the close cross and the backdrop also cancel. */
"use client";

import React from "react";
import { Button, Modal } from "@devdigest/ui";
import { s } from "./styles";

export function ConfirmModal({
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    // The modal renders inside the card that opened it: keep its clicks from
    // reaching the card's own onClick (which navigates).
    <div onClick={(e) => e.stopPropagation()}>
      <Modal
        width={400}
        title={title}
        subtitle={body}
        onClose={onCancel}
        footer={
          <div style={s.footer}>
            <Button kind="ghost" size="sm" onClick={onCancel}>
              {cancelLabel}
            </Button>
            <Button kind="danger" size="sm" onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </div>
        }
      />
    </div>
  );
}
