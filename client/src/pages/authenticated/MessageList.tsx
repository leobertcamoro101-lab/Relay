import { useCallback, useEffect, useRef, useState } from "react";
import { formatSeen, seenByNames, type Reader } from "../../utils/receipts";
import { splitMentions } from "../../utils/mentions";
import { useMessageEditing } from "../../hooks/useMessageEditing";
import { useClickOutside } from "../../hooks/useClickOutside";
import { useMenuKeyboard } from "../../hooks/useMenuKeyboard";
import { Pencil, Trash2, MoreVertical, CornerUpLeft } from "lucide-react";
import { useAttachmentEditing } from "../../hooks/useAttachmentEditing";
import { ATTACHMENT_ACCEPT } from "../../utils/attachments";
import MessageEditPanel from "./MessageEditPanel";
import ReactionPicker from "./ReactionPicker";
import ReactionBar from "./ReactionBar";
import AttachmentPreview from "./AttachmentPreview";
import ReplyQuote from "./ReplyQuote";
import ConfirmDialog from "../../components/ConfirmDialog";
import TypingIndicator from "./TypingIndicator";
import type { ChatMessage, MessageAttachment, TypingUser, User } from "../../types";

const formatTime = (timestamp: number) =>
  new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

// Touch screens have no hover, so message actions there appear on tap instead.
const canHover = () =>
  typeof window === "undefined" || !window.matchMedia || !window.matchMedia("(hover: none)").matches;

const prefersReducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

interface MessageListProps {
  readers?: Reader[]; // who has seen the room (read receipts); omit to hide "Seen by"
  messages: ChatMessage[];
  currentUser: User | null;
  typingUsers: TypingUser[];
  onEditMessage: (id: string, text: string, attachment?: MessageAttachment | null) => void;
  onDeleteMessage: (id: string) => void;
  onToggleReaction?: (id: string, emoji: string) => void; // omit to hide reactions
  onReply?: (message: ChatMessage) => void; // omit to hide the Reply button
  // Set a new object to scroll to a message and flash it (e.g. a search result).
  jumpRequest?: { id: string; nonce: number } | null;
}

const MessageList = ({
  messages,
  currentUser,
  typingUsers,
  onEditMessage,
  onDeleteMessage,
  onToggleReaction,
  onReply,
  jumpRequest,
  readers,
}: MessageListProps) => {
  const bottomRef = useRef<HTMLDivElement>(null);
  const { editingId, editText, setEditText, startEdit, cancelEdit: cancelTextEdit } = useMessageEditing(onEditMessage);
  const {
    attachmentDraft,
    isSaving,
    editError,
    fileInputRef,
    beginEdit,
    cancelEdit,
    saveEdit,
    openFilePicker,
    markRemoved,
    undoRemove,
    handleReplacePick,
  } = useAttachmentEditing({ editText, onEditMessage, startEdit, cancelTextEdit });
  const [openMessageId, setOpenMessageId] = useState<string | null>(null);
  const closeMenu = useCallback(() => setOpenMessageId(null), []);
  const menuRef = useClickOutside(closeMenu);
  const {
    menuRef: menuKeysRef,
    triggerRef: menuTriggerRef,
    onKeyDown: onMenuKeyDown,
  } = useMenuKeyboard(openMessageId !== null, closeMenu);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [messages, typingUsers]);

  // Scroll to the quoted message and flash it. If the original isn't in the
  // loaded history (or was deleted) there is nothing to scroll to — no-op.
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const jumpToMessage = useCallback((id: string) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "center" });
    setHighlightId(id);
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlightId(null), 1500);
  }, []);
  useEffect(() => () => {
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
  }, []);
  useEffect(() => {
    if (jumpRequest) jumpToMessage(jumpRequest.id);
  }, [jumpRequest, jumpToMessage]);

  const replyButton = (msg: ChatMessage) =>
    onReply && (
      <button
        type="button"
        onClick={() => onReply(msg)}
        title="Reply"
        aria-label="Reply"
        className="p-1.5 sm:p-2 rounded-full hover:bg-relay-hover text-relay-ink-subtle"
      >
        <CornerUpLeft size={20} />
      </button>
    );

  // Deleting asks first, in an in-app dialog (window.confirm is unstyled, blocks
  // the page and is skipped by some embedded browsers).
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  // Where focus goes when the dialog closes: back on the "⋮" button on cancel,
  // or the message list itself after a delete (the button's message is gone).
  const deleteReturnFocusRef = useRef<HTMLElement | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  // Touch only: the message whose actions are showing after a tap. (The action
  // buttons are visually hidden with "sr-only", not display:none, so they stay
  // in the accessibility tree and the Tab order: screen-reader and keyboard
  // users can always reach them, and they appear on hover, focus, or tap.
  // sr-only is position:absolute, so the list below is `relative`: that keeps
  // those hidden buttons inside the scroll area instead of stretching the page.)
  const [tapRevealId, setTapRevealId] = useState<string | null>(null);
  const handleLogClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (canHover()) return; // desktop uses :hover / :focus-within instead
    const target = e.target as HTMLElement;
    // Taps on controls (reply, react, ⋮, links, media) do their own thing.
    if (target.closest("button, a, input, video, audio, [role='menuitem']")) return;
    const id = (target.closest("[data-msg-id]") as HTMLElement | null)?.dataset.msgId ?? null;
    setTapRevealId((prev) => (id && prev !== id ? id : null));
  };
  const handleDelete = (id: string) => {
    deleteReturnFocusRef.current = menuTriggerRef.current;
    setPendingDeleteId(id);
  };
  const confirmDelete = () => {
    if (pendingDeleteId) onDeleteMessage(pendingDeleteId);
    deleteReturnFocusRef.current = logRef.current;
    setPendingDeleteId(null);
  };



  // Read receipts show under your latest message only.
  let lastMineIndex = -1;
  if (readers) {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.type !== "SYSTEM" && (m.userId === currentUser?.id || m.isMine)) {
        lastMineIndex = i;
        break;
      }
    }
  }

  return (

    <div ref={logRef} tabIndex={-1} className="relative flex-1 overflow-y-auto p-4 space-y-2 focus:outline-none" role="log" aria-label="Messages" aria-live="polite" onClick={handleLogClick}>
      {messages.map((msg, i) => {
        if (msg.type === "SYSTEM") {
          return (
            <div key={msg.id ?? `sys-${i}`} className="text-center">
              <span className="text-relay-ink-subtle text-xs">{msg.text}</span>
            </div>
          );
        }

        const isMine = msg.userId === currentUser?.id || msg.isMine;
        const isEditing = editingId === msg.id;
        const isMenuOpen = msg.id === openMessageId;

        return (
          <div
            key={msg.id || i}
            id={msg.id ? `msg-${msg.id}` : undefined}
            className={`flex rounded-xl transition-colors duration-500 motion-reduce:transition-none ${
              isMine ? "justify-end" : "justify-start"
            } ${msg.id && msg.id === highlightId ? "bg-relay-accent/15" : ""}`}
          >
            <div
              data-msg-id={msg.id}
              className={`group max-w-xs sm:max-w-md ${isMine ? "items-end" : "items-start"} flex flex-col`}
            >
              {!isMine && (
                <span className="text-xs text-relay-ink-subtle mb-1 ml-1">
                  {msg.username}
                </span>
              )}

              <div className="flex items-center gap-1">
                {isMine && !isEditing && msg.id && (
                  <div className={`flex items-center gap-1 ${tapRevealId === msg.id ? "" : "sr-only"} group-hover:not-sr-only group-focus-within:not-sr-only`}>
                    {replyButton(msg)}
                    {onToggleReaction && (
                      <ReactionPicker onPick={(emoji) => onToggleReaction(msg.id!, emoji)} />
                    )}
                    <div className="relative" ref={isMenuOpen ? menuRef : undefined}>
                      <button
                        ref={isMenuOpen ? menuTriggerRef : undefined}
                        type="button"
                        aria-haspopup="menu"
                        aria-expanded={isMenuOpen}
                        onClick={() => setOpenMessageId(isMenuOpen ? null : msg.id!)}
                        className="p-1.5 sm:p-2 rounded-full hover:bg-relay-hover text-relay-ink-subtle"
                        title="Message options"
                        aria-label="Message options"
                      >
                        <MoreVertical size={20} />
                      </button>
                      {isMenuOpen && (
                        <div
                          ref={menuKeysRef}
                          role="menu"
                          aria-label="Message actions"
                          onKeyDown={onMenuKeyDown}
                          className="absolute right-0 top-full mt-1 w-48 bg-relay-surface rounded-lg shadow-lg border border-relay-border py-1 z-10"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => { setOpenMessageId(null); beginEdit(msg); }}
                            title="Edit message"
                            className="w-full flex items-center gap-2 px-4 py-2 text-sm text-relay-ink-muted hover:bg-relay-hover bg-transparent border-0 rounded-none m-0 justify-start"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" /> Edit
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => { handleDelete(msg.id!); setOpenMessageId(null); }}
                            title="Delete message"
                            className="w-full flex items-center gap-2 px-4 py-2 text-sm text-relay-danger hover:bg-relay-danger-soft"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {isEditing ? (
                  <MessageEditPanel
                    message={msg}
                    draft={attachmentDraft}
                    editText={editText}
                    isSaving={isSaving}
                    error={editError}
                    onTextChange={setEditText}
                    onSave={() => saveEdit(msg)}
                    onCancel={cancelEdit}
                    onReplaceFile={openFilePicker}
                    onRemoveFile={markRemoved}
                    onUndoRemove={undoRemove}
                  />
                ) : (
                  <div
                    className={`rounded-2xl text-sm overflow-hidden ${
                      isMine
                        ? "bg-relay-accent text-white rounded-tr-sm"
                        : "bg-relay-hover text-relay-ink rounded-tl-sm"
                    } ${msg.attachment ? "" : "px-4 py-2.5"}`}
                  >
                    {msg.replyTo && (
                      <ReplyQuote
                        reply={msg.replyTo}
                        isMine={!!isMine}
                        onJump={jumpToMessage}
                        className={msg.attachment ? "m-2 w-auto" : "mb-2"}
                      />
                    )}
                    {msg.attachment && (
                      <AttachmentPreview attachment={msg.attachment} isMine={!!isMine} />
                    )}
                    {msg.text && (
                      <p className={`break-words ${msg.attachment ? "px-4 py-2" : ""}`}>
                        {splitMentions(msg.text, msg.mentions).map((part, k) =>
                          part.mention ? (
                            <span
                              key={k}
                              data-mention={part.mention.userId}
                              className={`font-semibold rounded px-0.5 ${
                                part.mention.userId === currentUser?.id
                                  ? "bg-relay-accent/20 text-relay-accent-text"
                                  : isMine
                                    ? "underline underline-offset-2"
                                    : "text-relay-accent-text"
                              }`}
                            >
                              {part.text}
                            </span>
                          ) : (
                            part.text
                          ),
                        )}
                      </p>
                    )}
                  </div>
                )}

                {!isMine && msg.id && (onToggleReaction || onReply) && (
                  <div className={`flex items-center ${tapRevealId === msg.id ? "" : "sr-only"} group-hover:not-sr-only group-focus-within:not-sr-only`}>
                    {onToggleReaction && (
                      <ReactionPicker align="left" onPick={(emoji) => onToggleReaction(msg.id!, emoji)} />
                    )}
                    {replyButton(msg)}
                  </div>
                )}
              </div>

              <ReactionBar
                reactions={msg.reactions}
                currentUserId={currentUser?.id}
                onToggle={onToggleReaction && msg.id ? (emoji) => onToggleReaction(msg.id!, emoji) : undefined}
              />

              <span className="text-xs text-relay-ink-subtle mt-1 mx-1">
                {msg.timestamp ? formatTime(msg.timestamp) : ""}
                {msg.edited ? " (edited)" : ""}
              </span>
              {i === lastMineIndex && msg.timestamp && readers && (() => {
                const seen = formatSeen(seenByNames(readers, msg.timestamp, currentUser?.id));
                return seen ? (
                  <span aria-live="off" data-testid="seen-by" className="text-xs text-relay-ink-subtle mx-1 break-words">
                    {seen}
                  </span>
                ) : null;
              })()}
            </div>
          </div>
        );
      })}

      <TypingIndicator typingUsers={typingUsers} />

      {/* One shared hidden picker for "replace file" while editing. Kept outside
          the per-message div.group so each bubble has a single <input> (the
          edit field) — e2e selectors like `div.group input` rely on that. */}
      <input
        ref={fileInputRef}
        type="file"
        accept={ATTACHMENT_ACCEPT}
        onChange={handleReplacePick}
        className="hidden"
        aria-label="Choose a replacement file"
      />
      <div ref={bottomRef} />

      <ConfirmDialog
        open={pendingDeleteId !== null}
        title="Delete this message?"
        message="This can't be undone."
        confirmLabel="Delete"
        danger
        returnFocusRef={deleteReturnFocusRef}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDeleteId(null)}
      />
    </div>
  );
};

export default MessageList;
