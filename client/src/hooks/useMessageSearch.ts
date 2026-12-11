import { useCallback, useEffect, useRef, useState } from "react";
import { useHttpClient } from "./useHttpClient";
import type { ChatMessage } from "../types";

export const MIN_SEARCH_LENGTH = 2; // the server rejects anything shorter
const SEARCH_DEBOUNCE_MS = 300;

export type SearchStatus = "idle" | "loading" | "done" | "error";

// Search inside the room you're viewing (GET /messages/search). Debounced, and
// a slow response for an older query can never overwrite a newer one. Changing
// room clears the search, since results belong to one room.
export const useMessageSearch = (token: string | null, room: string) => {
  const { sendRequest } = useHttpClient();
  const [query, setQueryState] = useState("");
  const [results, setResults] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState<SearchStatus>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestId = useRef(0);

  const reset = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    requestId.current++;
    setQueryState("");
    setResults([]);
    setStatus("idle");
  }, []);

  useEffect(() => reset(), [room, reset]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const setQuery = useCallback(
    (value: string) => {
      setQueryState(value);
      if (timer.current) clearTimeout(timer.current);
      const id = ++requestId.current;
      const q = value.trim();

      if (q.length < MIN_SEARCH_LENGTH || !token) {
        setResults([]);
        setStatus("idle");
        return;
      }
      setStatus("loading");
      timer.current = setTimeout(async () => {
        try {
          const data = await sendRequest(
            `${import.meta.env.VITE_BACKEND_URL}/messages/search?room=${encodeURIComponent(room)}&q=${encodeURIComponent(q)}`,
            "GET",
            null,
            { Authorization: `Bearer ${token}` }
          );
          if (id !== requestId.current) return; // superseded by a newer query
          setResults(data.results ?? []);
          setStatus("done");
        } catch {
          if (id !== requestId.current) return;
          setResults([]);
          setStatus("error");
        }
      }, SEARCH_DEBOUNCE_MS);
    },
    [token, room, sendRequest]
  );

  return { query, setQuery, results, status, reset };
};
