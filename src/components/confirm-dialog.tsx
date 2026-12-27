"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  busy?: boolean;
  confirmDisabled?: boolean;
  children?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

function DialogIcon({ danger }: { danger: boolean }) {
  const props = {
    width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
    strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const,
  };
  return danger
    ? <svg {...props}><path d="M12 4 3.8 18.5h16.4L12 4Z" /><path d="M12 9.5v4" /><circle cx="12" cy="16.2" r=".6" fill="currentColor" stroke="none" /></svg>
    : <svg {...props}><path d="M12 3.5 5 6.3v4.9c0 4.1 2.7 7.3 7 9.3 4.3-2 7-5.2 7-9.3V6.3l-7-2.8Z" /><path d="m9.2 12.1 2 2 3.7-4.2" /></svg>;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "确认",
  cancelLabel = "取消",
  tone = "primary",
  busy = false,
  confirmDisabled = false,
  children,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => () => {
    if (dialogRef.current?.open) dialogRef.current.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current && !busy) onCancel();
      }}
    >
      <div className="confirm-dialog__panel">
        <div className={`confirm-dialog__badge${tone === "danger" ? " confirm-dialog__badge--danger" : ""}`} aria-hidden="true">
          <DialogIcon danger={tone === "danger"} />
        </div>
        <div className="confirm-dialog__body">
          <h2 id={titleId} className="confirm-dialog__title">{title}</h2>
          {description && <p id={descriptionId} className="confirm-dialog__desc">{description}</p>}
          {children}
        </div>
        <div className="confirm-dialog__actions">
          <button
            type="button"
            className="campus-button campus-button--secondary min-h-10 px-4 text-sm"
            disabled={busy}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`campus-button min-h-10 px-4 text-sm${tone === "danger" ? " confirm-dialog__danger" : ""}`}
            disabled={busy || confirmDisabled}
            onClick={onConfirm}
          >
            {busy ? "处理中…" : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
