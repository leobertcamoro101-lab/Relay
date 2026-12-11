import { useEffect, useId, useRef } from "react";
import type { KeyboardEvent } from "react";
import { Search, X } from "lucide-react";
import { splitHighlight, snippetAround } from "../../utils/highlight";
import { MIN_SEARCH_LENGTH, type SearchStatus } from "../../hooks/useMessageSearch";
import type { ChatMessage } from "../../types";

interface SearchPanelProps {
  query: string;
  onQueryChange: (value: string) => void;
  results: ChatMessage[];
  status: SearchStatus;
  loadedIds: Set<string>; // messages currently on screen: only these can be jumped to
  onPick: (message: ChatMessage) => void;
  onClose: () => void;
}

const formatWhen = (timestamp?: number) =>
  timestamp
    ? new Date(timestamp).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })
    : "";

const Highlighted = ({ text, query }: { text: string; query: string }) => (
  <>
    {splitHighlight(text, query).map((run, i) =>
      run.match ? (
        <mark key={i} className="bg-relay-accent/25 text-relay-ink rounded-sm px-0.5">{run.text}</mark>
      ) : (
        <span key={i}>{run.text}</span>
      )
    )}
  </>
);

// The search bar under the chat header: an input plus a list of matches. Lives
// inside <main>, so it is inert together with it while the mobile drawer is open.
const SearchPanel = ({ query, onQueryChange, results, status, loadedIds, onPick, onClose }: SearchPanelProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const statusId = useId();
  const q = query.trim();

  useEffect(() => inputRef.current?.focus(), []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
    }
  };

  let message = "";
  if (q.length === 0) message = "";
  else if (q.length < MIN_SEARCH_LENGTH) message = `Type at least ${MIN_SEARCH_LENGTH} characters.`;
  else if (status === "loading") message = "Searching…";
  else if (status === "error") message = "Search failed. Try again.";
  else if (status === "done") message = results.length === 0 ? "No messages found." : `${results.length} ${results.length === 1 ? "result" : "results"}`;

  return (
    <div role="search" onKeyDown={onKeyDown} className="bg-relay-surface border-b border-relay-border px-4 py-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search aria-hidden="true" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-relay-ink-subtle" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            maxLength={100}
            placeholder="Search this chat…"
            aria-label="Search messages in this chat"
            aria-describedby={statusId}
            className="w-full bg-relay-hover border border-relay-border text-relay-ink text-sm rounded-xl pl-9 pr-3 py-2.5 outline-none focus:border-relay-ring placeholder-relay-ink-subtle [&::-webkit-search-cancel-button]:appearance-none"
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close search"
          title="Close search"
          className="shrink-0 -m-1 p-3 rounded-lg text-relay-ink-subtle hover:text-relay-ink hover:bg-relay-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-relay-ring"
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <p id={statusId} role="status" className="text-xs text-relay-ink-subtle mt-2 min-h-4">{message}</p>

      {status === "done" && results.length > 0 && (
        <ul className="mt-1 max-h-64 overflow-y-auto divide-y divide-relay-border border border-relay-border rounded-xl">
          {results.map((m) => {
            const canJump = !!m.id && loadedIds.has(m.id);
            const text = m.text || (m.attachment ? `📎 ${m.attachment.name}` : "");
            return (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => onPick(m)}
                  aria-label={`${m.username}, ${formatWhen(m.timestamp)}: ${text}${canJump ? "" : " (earlier in this chat)"}`}
                  className="w-full text-left px-3 py-2.5 min-h-11 hover:bg-relay-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-relay-ring"
                >
                  <span className="flex items-baseline justify-between gap-3 text-xs text-relay-ink-subtle">
                    <span className="font-medium text-relay-ink-muted truncate">{m.username}</span>
                    <span className="shrink-0">{formatWhen(m.timestamp)}</span>
                  </span>
                  <span className="block text-sm text-relay-ink break-words">
                    <Highlighted text={snippetAround(text, q)} query={q} />
                  </span>
                  {!canJump && <span className="block text-xs text-relay-ink-subtle mt-0.5">Earlier in this chat</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default SearchPanel;
