import { useEffect, useState } from "react";
import type { MentionPerson } from "../utils/mentions";
import type { SearchPeople } from "../utils/mentionSearch";

export const MENTION_SEARCH_DEBOUNCE_MS = 250;

// People found by searching for what is typed after the "@". Waits for a pause
// in typing, drops a slow answer if the query has moved on, and is empty when
// nothing is being searched (query null/empty, or no search function).
export function useMentionPeople(query: string | null, search?: SearchPeople): MentionPerson[] {
  const [found, setFound] = useState<MentionPerson[]>([]);
  const q = query?.trim() ?? "";

  useEffect(() => {
    if (!search || !q) {
      setFound([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      search(q, controller.signal)
        .then((people) => {
          if (!controller.signal.aborted) setFound(people);
        })
        .catch(() => {
          if (!controller.signal.aborted) setFound([]); // offline etc.: keep the known people only
        });
    }, MENTION_SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, search]);

  return found;
}
