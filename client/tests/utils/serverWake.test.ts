import { describe, it, expect, vi } from "vitest";
import { waitForServer } from "../../src/utils/serverWake";

const ok = () => Promise.resolve({ ok: true, status: 200 } as Response);
const unavailable = () => Promise.resolve({ ok: false, status: 503 } as Response);

// A fake clock: sleeping advances time instantly, so the tests never really wait.
function clock() {
  let t = 0;
  const sleep = vi.fn(async (ms: number) => {
    t += ms;
  });
  return { now: () => t, sleep };
}

describe("waitForServer", () => {
  it("resolves true on the first ping when the server is already awake", async () => {
    const fetchFn = vi.fn(ok);
    const c = clock();
    const result = await waitForServer({ url: "http://api.test/api/health", fetchFn, ...c });
    expect(result).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(c.sleep).not.toHaveBeenCalled();
  });

  it("pings the given url without using a cached response", async () => {
    const fetchFn = vi.fn(ok);
    await waitForServer({ url: "http://api.test/api/health", fetchFn, ...clock() });
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://api.test/api/health");
    expect(init.cache).toBe("no-store");
  });

  it("keeps retrying after network errors (the CORS-less proxy error) until the server answers", async () => {
    const fetchFn = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockImplementation(ok);
    const c = clock();
    const result = await waitForServer({ url: "u", fetchFn, retryDelayMs: 3000, ...c });
    expect(result).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(c.sleep).toHaveBeenCalledTimes(2);
    expect(c.sleep.mock.calls[0][0]).toBe(3000);
  });

  it("treats a non-2xx answer (for example a 503 while booting) as not ready yet", async () => {
    const fetchFn = vi.fn().mockImplementationOnce(unavailable).mockImplementation(ok);
    const result = await waitForServer({ url: "u", fetchFn, ...clock() });
    expect(result).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("gives up with false once the total wait is used up", async () => {
    const fetchFn = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const result = await waitForServer({
      url: "u",
      fetchFn,
      maxWaitMs: 10_000,
      retryDelayMs: 3000,
      ...clock(),
    });
    expect(result).toBe(false);
    // pings at t = 0, 3s, 6s, 9s; a fifth would run past the limit
    expect(fetchFn).toHaveBeenCalledTimes(4);
  });

  it("returns false without pinging when already aborted", async () => {
    const fetchFn = vi.fn(ok);
    const ctrl = new AbortController();
    ctrl.abort();
    const result = await waitForServer({ url: "u", fetchFn, signal: ctrl.signal, ...clock() });
    expect(result).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("returns false when aborted between pings", async () => {
    const ctrl = new AbortController();
    const fetchFn = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const sleep = vi.fn(async () => ctrl.abort());
    const result = await waitForServer({
      url: "u",
      fetchFn,
      signal: ctrl.signal,
      now: () => 0,
      sleep,
    });
    expect(result).toBe(false);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("gives up on a single hung ping after attemptTimeoutMs and tries again", async () => {
    let calls = 0;
    const fetchFn = vi.fn((_url: string, init?: RequestInit) => {
      calls += 1;
      if (calls > 1) return ok();
      // first ping hangs until the helper aborts it
      return new Promise<Response>((_res, rej) => {
        init?.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")));
      });
    });
    const result = await waitForServer({
      url: "u",
      fetchFn: fetchFn as unknown as typeof fetch,
      attemptTimeoutMs: 20,
      retryDelayMs: 1,
      sleep: async () => {},
    });
    expect(result).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});
