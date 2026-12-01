import { useContext, useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { AuthContext } from "../../context/auth-context";
import { useHttpClient } from "../../hooks/useHttpClient";
import Avatar from "../../components/Avatar";

interface FoundUser {
  id: string;
  firstName: string;
  lastName: string;
  image: string;
}

interface UserSearchProps {
  // Starting the conversation (POST /conversations, refreshing the DM
  // list, switching rooms) is owned by the parent — this component only
  // finds the user and reports the pick.
  onSelectUser: (userId: string) => void;
}

const SEARCH_DEBOUNCE_MS = 250;

const UserSearch = ({ onSelectUser }: UserSearchProps) => {
  const auth = useContext(AuthContext);
  const { sendRequest } = useHttpClient();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FoundUser[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const listId = useId();

  // Debounce: wait for a pause in typing before hitting the API. Each new
  // keystroke bumps requestId, so a slow earlier response can never overwrite
  // the results of a newer query.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestId = useRef(0);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const search = async (value: string, id: number) => {
    try {
      const data = await sendRequest(
        `${import.meta.env.VITE_BACKEND_URL}/users?q=${encodeURIComponent(value)}`,
        "GET",
        null,
        { Authorization: `Bearer ${auth.token}` }
      );
      if (id !== requestId.current) return; // a newer query superseded this one
      setResults(data.users);
      setActiveIndex(-1);
      setOpen(true);
    } catch {
      // error already captured by useHttpClient's error state
    }
  };

  const handleChange = (value: string) => {
    setQuery(value);
    if (timer.current) clearTimeout(timer.current);
    const id = ++requestId.current;

    if (!value.trim()) {
      setResults([]);
      setActiveIndex(-1);
      setOpen(false);
      return;
    }
    timer.current = setTimeout(() => void search(value, id), SEARCH_DEBOUNCE_MS);
  };

  const handleSelect = (user: FoundUser) => {
    if (timer.current) clearTimeout(timer.current);
    requestId.current++;
    setQuery("");
    setResults([]);
    setActiveIndex(-1);
    setOpen(false);
    onSelectUser(user.id);
  };

  const showList = open && results.length > 0;
  const optionId = (i: number) => `${listId}-option-${i}`;

  // Combobox keyboard support: arrows move through the results while focus
  // stays in the input, Enter picks, Escape closes.
  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (results.length === 0) return;
      e.preventDefault();
      if (!open) setOpen(true);
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((i) => (i + step + results.length) % results.length);
      return;
    }
    if (e.key === "Enter" && showList && activeIndex >= 0) {
      e.preventDefault();
      handleSelect(results[activeIndex]);
    }
  };

  return (
    <div className="relative px-3 pb-3">
      <input
        id="user-search"
        name="userSearch"
        type="text"
        role="combobox"
        aria-expanded={showList}
        aria-controls={showList ? listId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={showList && activeIndex >= 0 ? optionId(activeIndex) : undefined}
        value={query}
        onChange={(e) => handleChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Find people…"
        aria-label="Find people"
        autoComplete="off"
        className="w-full bg-relay-hover text-relay-ink text-sm rounded-lg px-3 py-2 placeholder-relay-ink-subtle focus:outline-none focus:ring-1 focus:ring-relay-accent"
      />

      {showList && (
        <div
          id={listId}
          role="listbox"
          aria-label="People"
          className="absolute left-3 right-3 mt-1 bg-relay-surface border border-relay-border rounded-lg shadow-lg z-10 max-h-60 overflow-y-auto"
        >
          {results.map((u, i) => (
            <div
              key={u.id}
              id={optionId(i)}
              role="option"
              aria-selected={i === activeIndex}
              // keep focus in the input when clicking an option
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleSelect(u)}
              className={`w-full flex items-center gap-2 px-3 py-2 text-left text-sm text-relay-ink-muted hover:bg-relay-hover cursor-pointer ${
                i === activeIndex ? "bg-relay-hover" : ""
              }`}
            >
              <div className="w-6 h-6 shrink-0">
                <Avatar image={u.image} alt={u.firstName} width="24px" />
              </div>
              {u.firstName} {u.lastName}
            </div>
          ))}
        </div>
      )}

      {open && results.length === 0 && query.trim() && (
        <div role="status" className="absolute left-3 right-3 mt-1 bg-relay-surface border border-relay-border rounded-lg shadow-lg z-10 px-3 py-2 text-sm text-relay-ink-subtle">
          No users found.
        </div>
      )}
    </div>
  );
};

export default UserSearch;
