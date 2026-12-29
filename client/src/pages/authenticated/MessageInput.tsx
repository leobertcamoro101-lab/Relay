import { useState, useRef, useCallback, useContext, useEffect, useLayoutEffect } from 'react';
import { Paperclip, File as FileIcon, X, CornerUpLeft } from 'lucide-react';
import { AuthContext } from '../../context/auth-context';
import { useHttpClient } from '../../hooks/useHttpClient';
import FilePicker from '../../components/FilePicker';
import { ATTACHMENT_ACCEPT, MAX_ATTACHMENT_BYTES, formatFileSize, pixelSize } from '../../utils/attachments';
import { activeMentionQuery, insertMention, matchPeople, mentionIdsInText, mergePeople, type MentionPerson } from '../../utils/mentions';
import type { SearchPeople } from '../../utils/mentionSearch';
import { useMentionPeople } from '../../hooks/useMentionPeople';
import type { MessageAttachment, ReplyPreview } from '../../types';

interface MessageInputProps {
  onSend: (text: string, attachment?: MessageAttachment, replyTo?: string, mentions?: string[]) => void;
  onTyping: (isTyping: boolean) => void;
  replyingTo?: ReplyPreview | null; // message being replied to, if any
  onCancelReply?: () => void;
  mentionCandidates?: MentionPerson[]; // people you can @mention here; omit (e.g. in a DM) to turn @ off
  searchPeople?: SearchPeople; // also look people up by name (offline users, people not in your DMs)
}

const MessageInput = ({ onSend, onTyping, replyingTo, onCancelReply, mentionCandidates, searchPeople }: MessageInputProps) => {
  const [text, setText] = useState('');
  const [caret, setCaret] = useState(0);
  const [activeIdx, setActiveIdx] = useState(0);
  const [mentionDismissed, setMentionDismissed] = useState(false);
  const pendingCaret = useRef<number | null>(null);
  const pickedMentions = useRef<Map<string, string>>(new Map()); // id -> name of people picked from the @ list
  const textInputRef = useRef<HTMLInputElement>(null);
  const typingRef = useRef(false);
  const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const auth = useContext(AuthContext);
  const { sendRequest } = useHttpClient();
  const [file, setFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  // Revoke the object URL whenever it's replaced or the component unmounts,
  // so selecting several images in a row doesn't leak blob URLs.
  useEffect(() => {
    return () => {
      if (filePreviewUrl) URL.revokeObjectURL(filePreviewUrl);
    };
  }, [filePreviewUrl]);

  // Starting a reply puts the cursor in the box so you can just type.
  const replyId = replyingTo?.id;
  useEffect(() => {
    if (replyId) textInputRef.current?.focus();
  }, [replyId]);

  const removeFile = useCallback(() => {
    setFile((current) => {
      if (current) {
        setFilePreviewUrl((prevUrl) => {
          if (prevUrl) URL.revokeObjectURL(prevUrl);
          return null;
        });
      }
      return null;
    });
    setFileError(null);
  }, []);

  const handlePick = (picked: File | null, error: string) => {
    if (!picked) {
      setFileError(error); // keep any existing selection
      return;
    }
    setFileError(null);
    setFile(picked);
    setFilePreviewUrl(
      picked.type.startsWith('image/') ? URL.createObjectURL(picked) : null
    );
  };

  // "@" is on in rooms (mentionCandidates given) and off in a DM.
  const mentionQuery = mentionCandidates ? activeMentionQuery(text, caret) : null;
  const searching = mentionQuery && !mentionDismissed ? mentionQuery.query : null;
  const foundPeople = useMentionPeople(searching, searchPeople);
  const mentionOptions =
    searching === null
      ? []
      : mergePeople(
          matchPeople(mentionCandidates ?? [], searching),
          // search also matches the text anywhere in a name; the list only shows names that fit what is typed
          matchPeople(foundPeople, searching),
        );
  const mentionOpen = mentionOptions.length > 0;

  const pickMention = (person: MentionPerson) => {
    if (!mentionQuery) return;
    const next = insertMention(text, mentionQuery.start, caret, person.username);
    pickedMentions.current.set(person.id, person.username);
    setText(next.text);
    setCaret(next.caret);
    setActiveIdx(0);
    pendingCaret.current = next.caret; // applied once the new text is in the input
  };

  // After picking a name, put the caret right after it.
  useLayoutEffect(() => {
    if (pendingCaret.current === null) return;
    const pos = pendingCaret.current;
    pendingCaret.current = null;
    textInputRef.current?.focus();
    textInputRef.current?.setSelectionRange(pos, pos);
  }, [text]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setText(e.target.value);
    setCaret(e.target.selectionStart ?? e.target.value.length);
    setMentionDismissed(false);
    setActiveIdx(0);

    // Send typing indicator
    if (!typingRef.current) {
      typingRef.current = true;
      onTyping(true);
    }
    if (typingTimeout.current) clearTimeout(typingTimeout.current);
    typingTimeout.current = setTimeout(() => {
      typingRef.current = false;
      onTyping(false);
    }, 1500);
  };

  const handleSubmit = useCallback(
    async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const trimmed = text.trim();
      if (!trimmed && !file) return; // nothing to send

      let attachment: MessageAttachment | undefined;

      if (file) {
        setIsUploading(true);
        setFileError(null);
        try {
          const formData = new FormData();
          formData.append('file', file);
          // NOTE: deliberately no Content-Type header here — the browser
          // sets the multipart boundary itself when the body is a
          // FormData. Setting it manually breaks the upload.
          const response = await sendRequest(
            `${import.meta.env.VITE_BACKEND_URL}/upload`,
            'POST',
            formData,
            { Authorization: `Bearer ${auth.token}` }
          );
          attachment = {
            url: response.url,
            name: file.name,
            type: file.type,
            size: file.size,
            ...pixelSize(response),
          };
        } catch (err) {
          setIsUploading(false);
          setFileError(err instanceof Error ? err.message : 'Upload failed. Try again.');
          return; // keep text + file selected so the user can retry
        }
        setIsUploading(false);
      }

      // Only pass extra arguments when needed, so plain sends keep the same
      // call shape as before.
      const mentionIds = mentionIdsInText(trimmed, pickedMentions.current);
      if (mentionIds.length > 0) {
        onSend(trimmed, attachment, replyingTo?.id, mentionIds);
        if (replyingTo) onCancelReply?.();
      } else if (replyingTo) {
        onSend(trimmed, attachment, replyingTo.id);
        onCancelReply?.();
      } else {
        onSend(trimmed, attachment);
      }
      pickedMentions.current = new Map();
      setText('');
      setCaret(0);
      removeFile();
      // Stop typing indicator
      typingRef.current = false;
      onTyping(false);
      if (typingTimeout.current) clearTimeout(typingTimeout.current);
    },
    [text, file, onSend, onTyping, sendRequest, auth.token, removeFile, replyingTo, onCancelReply]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // This is a single-line <input>, not a <textarea>, so Shift+Enter has
    // no newline to insert — it's just a no-op. We still need to
    // preventDefault() unconditionally on Enter, because a text <input>
    // inside a <form> submits natively on Enter regardless of shiftKey;
    // without this, Shift+Enter would silently fall through to that
    // native submit instead of being suppressed.
    if (mentionOpen) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = mentionOptions.length;
        setActiveIdx((i) => (e.key === 'ArrowDown' ? (i + 1) % n : (i - 1 + n) % n));
        return;
      }
      if ((e.key === 'Enter' && !e.nativeEvent.isComposing) || e.key === 'Tab') {
        e.preventDefault();
        pickMention(mentionOptions[Math.min(activeIdx, mentionOptions.length - 1)]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMentionDismissed(true);
        return;
      }
    }
    if (e.key === 'Escape' && replyingTo) {
      onCancelReply?.();
      return;
    }
    if (e.key === 'Enter') {
      if (e.nativeEvent.isComposing) return; // Enter confirms an IME candidate, not a send
      e.preventDefault();
      if (!e.shiftKey) {
        handleSubmit(e as unknown as React.FormEvent<HTMLFormElement>);
      }
    }
  };

  const canSubmit = (text.trim().length > 0 || file !== null) && !isUploading;

  return (
    <form onSubmit={handleSubmit} className="p-4 border-t border-relay-border">
      {replyingTo && (
        <div className="mb-2 flex items-center gap-2 rounded-xl border border-relay-border bg-relay-hover px-3 py-2">
          <CornerUpLeft size={16} className="shrink-0 text-relay-accent-text" />
          <div className="min-w-0 flex-1 border-l-2 border-relay-ring pl-2">
            <p className="truncate text-xs font-semibold text-relay-ink">
              Replying to {replyingTo.username}
            </p>
            <p className="truncate text-xs text-relay-ink-subtle">
              {replyingTo.text || replyingTo.attachmentName || 'Message'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            aria-label="Cancel reply"
            title="Cancel reply"
            className="shrink-0 rounded-full p-1 text-relay-ink-subtle hover:bg-relay-surface hover:text-relay-ink"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {file && (
        <div className="mb-2 flex items-center gap-2 rounded-xl border border-relay-border bg-relay-hover px-3 py-2">
          {filePreviewUrl ? (
            <img
              src={filePreviewUrl}
              alt={file.name}
              className="h-10 w-10 shrink-0 rounded object-cover"
            />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-relay-surface text-relay-ink-subtle">
              <FileIcon size={18} />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-relay-ink">{file.name}</p>
            <p className="text-xs text-relay-ink-subtle">{formatFileSize(file.size)}</p>
          </div>
          <button
            type="button"
            onClick={removeFile}
            disabled={isUploading}
            aria-label="Remove attachment"
            title="Remove attachment"
            className="shrink-0 rounded-full p-1 text-relay-ink-subtle hover:bg-relay-surface hover:text-relay-ink disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {fileError && (
        <p className="mb-2 text-xs text-relay-danger" role="alert">
          {fileError}
        </p>
      )}

      <div className="flex gap-2">
        <FilePicker
          accept={ATTACHMENT_ACCEPT}
          maxBytes={MAX_ATTACHMENT_BYTES}
          label="Choose a file to attach"
          title="Attach a file"
          icon={Paperclip}
          disabled={isUploading}
          onPick={handlePick}
          className="shrink-0 text-relay-ink-subtle hover:text-relay-ink transition-colors"
        />

        <div className="relative flex-1">
        {mentionOpen && (
          <ul
            id="mention-list"
            role="listbox"
            aria-label="People to mention"
            className="absolute bottom-full left-0 mb-2 w-64 max-w-full overflow-hidden rounded-xl border border-relay-border bg-relay-surface py-1 shadow-lg"
          >
            {mentionOptions.map((p, i) => (
              <li
                key={p.id}
                id={`mention-option-${i}`}
                role="option"
                aria-selected={i === Math.min(activeIdx, mentionOptions.length - 1)}
                onMouseDown={(e) => {
                  e.preventDefault(); // keep focus (and the caret) in the input
                  pickMention(p);
                }}
                className={`cursor-pointer px-4 py-2 text-sm text-relay-ink ${
                  i === Math.min(activeIdx, mentionOptions.length - 1) ? 'bg-relay-accent/12' : 'hover:bg-relay-hover'
                }`}
              >
                {p.username}
              </li>
            ))}
          </ul>
        )}
        <input
          id="message-text"
          ref={textInputRef}
          name="message"
          aria-label="Message"
          aria-controls={mentionOpen ? 'mention-list' : undefined}
          aria-activedescendant={mentionOpen ? `mention-option-${Math.min(activeIdx, mentionOptions.length - 1)}` : undefined}
          type="text"
          value={text}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onKeyUp={(e) => setCaret(e.currentTarget.selectionStart ?? text.length)}
          onClick={(e) => setCaret(e.currentTarget.selectionStart ?? text.length)}
          placeholder={file ? 'Add a caption (optional)…' : 'Type a message…'}
          maxLength={500}
          autoComplete="off"
          className="w-full bg-relay-hover border border-relay-border text-relay-ink text-sm
                     rounded-xl px-4 py-2.5 outline-none focus:border-relay-ring focus-visible:ring-2 focus-visible:ring-relay-ring
                     transition-colors placeholder-relay-ink-subtle"
        />
        </div>
        <button
          type="submit"
          disabled={!canSubmit}
          className="bg-relay-accent hover:bg-relay-accent-ink disabled:opacity-50
                     text-white font-bold px-5 py-2.5 rounded-xl transition-colors shrink-0"
        >
          {isUploading ? 'Uploading…' : 'Send'}
        </button>
      </div>
    </form>
  );
};

export default MessageInput;
