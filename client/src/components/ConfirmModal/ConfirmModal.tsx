/* ConfirmModal — confirmation for a destructive action: title, one sentence,
   Cancel + a danger button; the close cross and the backdrop also cancel. */
"use client";

import React from "react";
import { createPortal } from "react-dom";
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

  // Rendered in a portal so the card that opened it cannot dim or clip it (a
  // disabled card is semi-transparent). React events still bubble to that card
  // through the portal, so clicks are stopped here before its onClick navigates.
  return createPortal(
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
    </div>,
    document.body,
  );
}
