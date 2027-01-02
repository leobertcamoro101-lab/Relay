import { useCallback, useEffect, useRef, useState } from "react";
import { waitForServer } from "../utils/serverWake";

export type WakeStatus = "checking" | "waking" | "ready" | "failed";

/** A "ready" answer is trusted this long; after that we ping again, since an idle server can go back to sleep. */
export const READY_TTL_MS = 5 * 60_000;
/** A ping slower than this means the server is probably asleep, so we say so. */
export const SLOW_AFTER_MS = 2_500;

/**
 * Starts waking the backend as soon as the page mounts, so it's usually
 * awake by the time the person has typed their details. `ensureReady()` is
 * awaited before the real request and resolves true when the server answers.
 */
export function useServerWake(healthUrl: string) {
  const [status, setStatus] = useState<WakeStatus>("checking");
  const pending = useRef<Promise<boolean> | null>(null);
  const readyAt = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const slowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);

  const run = useCallback((): Promise<boolean> => {
    if (readyAt.current !== null && Date.now() - readyAt.current < READY_TTL_MS) {
      return Promise.resolve(true);
    }
    if (pending.current) return pending.current;

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setStatus("checking");
    slowTimer.current = setTimeout(() => {
      if (mounted.current) setStatus((s) => (s === "checking" ? "waking" : s));
    }, SLOW_AFTER_MS);

    const p = waitForServer({ url: healthUrl, signal: ctrl.signal }).then((ok) => {
      // Aborted by unmount (or a StrictMode remount): a newer run owns the state now.
      if (ctrl.signal.aborted) return false;
      if (slowTimer.current) clearTimeout(slowTimer.current);
      pending.current = null;
      if (ok) readyAt.current = Date.now();
      if (mounted.current) setStatus(ok ? "ready" : "failed");
      return ok;
    });
    pending.current = p;
    return p;
  }, [healthUrl]);

  useEffect(() => {
    mounted.current = true;
    void run();
    return () => {
      mounted.current = false;
      abortRef.current?.abort();
      pending.current = null;
      if (slowTimer.current) clearTimeout(slowTimer.current);
    };
  }, [run]);

  return { status, ensureReady: run };
}
