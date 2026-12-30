import { useCallback, useEffect, useRef, useState } from "react";

const API = () => `${import.meta.env.VITE_BACKEND_URL}/receipt-settings`;

// The "Send read receipts" switch for the account menu. Saved on the server, so
// it follows you to every device and it is the server that hides you from
// "Seen by". `sendReceipts` is null until the setting has loaded (it loads the
// first time `active` is true, e.g. when the menu opens). Toggling updates at
// once and is put back if the server refuses.
export function useReceiptSetting(token: string | null | undefined, active: boolean) {
  const [sendReceipts, setSend] = useState<boolean | null>(null);
  const current = useRef<boolean | null>(null);
  current.current = sendReceipts;
  const loadedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!token) {
      setSend(null);
      loadedFor.current = null;
      return;
    }
    if (!active || loadedFor.current === token) return;
    loadedFor.current = token;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(API(), { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) throw new Error("load failed");
        const data = (await res.json()) as { sendReceipts?: unknown };
        if (!cancelled && typeof data.sendReceipts === "boolean") setSend(data.sendReceipts);
      } catch {
        loadedFor.current = null; // try again the next time the menu opens
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, active]);

  const toggle = useCallback(async () => {
    const before = current.current;
    if (!token || before === null) return;
    const next = !before;
    setSend(next);
    try {
      const res = await fetch(API(), {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ sendReceipts: next }),
      });
      if (!res.ok) throw new Error("save failed");
    } catch {
      setSend(before); // the server did not take it: put the switch back
    }
  }, [token]);

  return { sendReceipts, toggle };
}
