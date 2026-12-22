import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const API = () => `${import.meta.env.VITE_BACKEND_URL}/mutes`;

const EMPTY: ReadonlySet<string> = new Set();

// The rooms and DMs this user has muted. Saved on the server, so the choice
// follows them across devices; the state here updates at once and is put back
// if the server refuses. A muted chat stays openable but gives no push, no
// unread dot and no count in the tab title.
export function useMutedRooms(token: string | null | undefined) {
  const [muted, setMuted] = useState<ReadonlySet<string>>(EMPTY);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  useEffect(() => {
    if (!token) {
      setMuted(EMPTY);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(API(), { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) return;
        const data = (await res.json()) as { rooms?: unknown };
        if (cancelled || !Array.isArray(data.rooms)) return;
        setMuted(new Set(data.rooms.filter((r): r is string => typeof r === "string")));
      } catch {
        /* offline: nothing muted locally, the server still withholds push */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const isMuted = useCallback((room: string) => muted.has(room), [muted]);

  const toggle = useCallback(
    async (room: string) => {
      if (!token) return;
      const next = !mutedRef.current.has(room);
      const apply = (on: boolean) =>
        setMuted((prev) => {
          const s = new Set(prev);
          if (on) s.add(room);
          else s.delete(room);
          return s;
        });
      apply(next);
      try {
        const res = await fetch(`${API()}/${encodeURIComponent(room)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ muted: next }),
        });
        if (!res.ok) apply(!next);
      } catch {
        apply(!next);
      }
    },
    [token],
  );

  return useMemo(() => ({ muted, isMuted, toggle }), [muted, isMuted, toggle]);
}
