import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { parseRoomName, ROOM_NAME_MAX } from "../utils/roomName";

interface CreateRoomDialogProps {
  open: boolean;
  /** Resolves to null when the room was created, or a message to show. */
  onCreate: (name: string) => Promise<string | null>;
  onCancel: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
}

/**
 * Modal for naming a new room. Same behaviour as ConfirmDialog: focus moves in
 * and returns on close, Tab stays inside, Escape or a backdrop click cancels.
 */
export default function CreateRoomDialog({ open, onCreate, onCancel, returnFocusRef }: CreateRoomDialogProps) {
  const titleId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const createRef = useRef<HTMLButtonElement>(null);
  const [name, setName] = useState("");
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName("");
    setServerError(null);
    setBusy(false);
    const previouslyFocused = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    return () => {
      const preferred = returnFocusRef?.current;
      const target = preferred?.isConnected ? preferred : previouslyFocused;
      if (target?.isConnected) target.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const trimmed = name.trim();
  const parsed = trimmed ? parseRoomName(name) : null;
  const clientError = parsed && "error" in parsed ? parsed.error : null;
  const preview = parsed && "id" in parsed ? parsed.id : null;
  const error = serverError ?? (trimmed.length >= 2 ? clientError : null);
  const canCreate = !!preview && !busy;

  const submit = async () => {
    if (!canCreate) return;
    setBusy(true);
    setServerError(null);
    const problem = await onCreate(name);
    if (problem) {
      setServerError(problem);
      setBusy(false);
    } else {
      onCancel(); // created: close
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
      return;
    }
    if (e.key === "Tab") {
      const first = inputRef.current;
      const last = createRef.current?.disabled ? cancelRef.current : createRef.current;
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
        if (e.target === e.currentTarget) onCancel();
      }}
      onKeyDown={handleKeyDown}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="w-full max-w-sm rounded-2xl border border-relay-border bg-relay-surface p-5 shadow-xl"
      >
        <h2 id={titleId} className="text-base font-bold text-relay-ink">
          Create a room
        </h2>
        <label htmlFor={`${titleId}-name`} className="mt-3 block text-sm font-medium text-relay-ink-muted">
          Room name
        </label>
        <input
          id={`${titleId}-name`}
          ref={inputRef}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setServerError(null);
          }}
          maxLength={ROOM_NAME_MAX + 8}
          autoComplete="off"
          aria-describedby={hintId}
          aria-invalid={error ? true : undefined}
          placeholder="e.g. design-chat"
          className="mt-1 w-full bg-relay-hover border border-relay-border text-relay-ink text-sm rounded-xl px-3 py-2.5 outline-none focus:border-relay-ring placeholder-relay-ink-subtle"
        />
        <p id={hintId} className="mt-2 min-h-5 text-xs text-relay-ink-subtle">
          {preview ? (
            <>
              It will be created as <span className="font-medium text-relay-ink"># {preview}</span>
            </>
          ) : (
            "Letters, numbers and hyphens, 2-24 characters. Anyone signed in can join."
          )}
        </p>
        <p role="alert" className="min-h-5 text-xs text-relay-danger">
          {error}
        </p>
        <div className="mt-3 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-relay-border px-4 py-2 text-sm font-medium text-relay-ink hover:bg-relay-hover"
          >
            Cancel
          </button>
          <button
            ref={createRef}
            type="submit"
            disabled={!canCreate}
            className="rounded-xl bg-relay-accent px-4 py-2 text-sm font-bold text-white hover:bg-relay-accent-ink disabled:opacity-50 disabled:hover:bg-relay-accent"
          >
            {busy ? "Creating…" : "Create"}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
