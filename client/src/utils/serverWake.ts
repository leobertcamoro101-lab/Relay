// Render's free instance spins down when idle. The first request after that
// is answered by Render's proxy with an error page that has no CORS headers,
// so the browser reports a confusing "Failed to fetch". Instead of retrying
// the real request (a retried signup could create the account twice), we poll
// the cheap, side-effect-free /api/health endpoint until the server is up,
// and only then send the real request, once.

export interface WaitForServerOptions {
  /** Full URL of the health endpoint. */
  url: string;
  /** Give up after this long in total. Free-tier cold starts take ~50s. */
  maxWaitMs?: number;
  /** How long to wait for one ping before trying again. */
  attemptTimeoutMs?: number;
  /** Pause between failed pings. */
  retryDelayMs?: number;
  /** Cancels the wait (returns false). */
  signal?: AbortSignal;
  // Injectable for tests.
  fetchFn?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export const WAKE_MAX_WAIT_MS = 90_000;
export const WAKE_ATTEMPT_TIMEOUT_MS = 15_000;
export const WAKE_RETRY_DELAY_MS = 3_000;

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const id = setTimeout(done, ms);
    function done() {
      clearTimeout(id);
      signal?.removeEventListener("abort", done);
      resolve();
    }
    signal?.addEventListener("abort", done);
  });
}

/** Resolves true as soon as the health endpoint answers 2xx, false on timeout or abort. */
export async function waitForServer(opts: WaitForServerOptions): Promise<boolean> {
  const {
    url,
    maxWaitMs = WAKE_MAX_WAIT_MS,
    attemptTimeoutMs = WAKE_ATTEMPT_TIMEOUT_MS,
    retryDelayMs = WAKE_RETRY_DELAY_MS,
    signal,
    fetchFn = (...args: Parameters<typeof fetch>) => fetch(...args),
    now = () => Date.now(),
    sleep: sleepFn = sleep,
  } = opts;

  const start = now();
  while (!signal?.aborted) {
    const ctrl = new AbortController();
    const onAbort = () => ctrl.abort();
    signal?.addEventListener("abort", onAbort);
    const timer = setTimeout(() => ctrl.abort(), attemptTimeoutMs);
    try {
      const res = await fetchFn(url, { cache: "no-store", signal: ctrl.signal });
      if (res.ok) return true;
    } catch {
      // Network error, CORS-less proxy error page, or this attempt timed out.
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
    if (signal?.aborted) return false;
    if (now() - start + retryDelayMs >= maxWaitMs) return false;
    await sleepFn(retryDelayMs, signal);
  }
  return false;
}
