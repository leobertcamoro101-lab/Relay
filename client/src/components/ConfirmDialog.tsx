import { useEffect, useId, useRef, type RefObject } from "react";
import { createPortal } from "react-dom";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Styles the confirm button as destructive (red). */
  danger?: boolean;
  /** Element to focus on close. Use when the opener unmounts (e.g. a closed menu item). */
  returnFocusRef?: RefObject<HTMLElement | null>;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Accessible replacement for window.confirm: a modal alertdialog.
 *  - focus moves to Cancel when it opens (the safe default for a destructive
 *    action) and returns to whatever had it before when it closes
 *  - Tab / Shift+Tab stay inside the dialog
 *  - Escape or a click on the backdrop cancels
 *  - rendered in a portal so no scrolling/overflow parent can clip it
 */
export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
  returnFocusRef,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const messageId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    return () => {
      const preferred = returnFocusRef?.current;
      const target = preferred?.isConnected ? preferred : previouslyFocused;
      if (target?.isConnected) target.focus();
    };
    // returnFocusRef is a stable ref object; only (re)run on open/close.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
      return;
    }
    if (e.key === "Tab") {
      // Only two focusable controls: cycle between them.
      const first = cancelRef.current;
      const last = confirmRef.current;
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel(); // backdrop click
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={message ? messageId : undefined}
        className="w-full max-w-sm rounded-2xl border border-relay-border bg-relay-surface p-5 shadow-xl"
      >
        <h2 id={titleId} className="text-base font-bold text-relay-ink">
          {title}
        </h2>
        {message && (
          <p id={messageId} className="mt-1 text-sm text-relay-ink-muted">
            {message}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-relay-border px-4 py-2 text-sm font-medium text-relay-ink hover:bg-relay-hover"
          >
            {cancelLabel}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2 text-sm font-bold text-white ${
              danger ? "bg-red-600 hover:bg-red-700" : "bg-relay-accent hover:bg-relay-accent-ink"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
