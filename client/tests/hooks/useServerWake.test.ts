import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, render, act } from "@testing-library/react";
import { StrictMode, createElement } from "react";

const { waitForServer } = vi.hoisted(() => ({ waitForServer: vi.fn() }));
vi.mock("../../src/utils/serverWake", () => ({ waitForServer }));

import {
  useServerWake,
  READY_TTL_MS,
  SLOW_AFTER_MS,
} from "../../src/hooks/useServerWake";

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const URL = "http://api.test/api/health";

beforeEach(() => {
  vi.useFakeTimers();
  waitForServer.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useServerWake", () => {
  it("starts waking the server as soon as it mounts", () => {
    waitForServer.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useServerWake(URL));
    expect(waitForServer).toHaveBeenCalledTimes(1);
    expect(waitForServer.mock.calls[0][0].url).toBe(URL);
    expect(result.current.status).toBe("checking");
  });

  it("becomes ready when the server answers, without ever saying it was waking if that was quick", async () => {
    const d = deferred<boolean>();
    waitForServer.mockReturnValue(d.promise);
    const { result } = renderHook(() => useServerWake(URL));
    await act(async () => {
      d.resolve(true);
    });
    expect(result.current.status).toBe("ready");
    await act(async () => {
      vi.advanceTimersByTime(SLOW_AFTER_MS + 1000);
    });
    expect(result.current.status).toBe("ready");
  });

  it("says the server is waking only when the ping is slow, then clears when it answers", async () => {
    const d = deferred<boolean>();
    waitForServer.mockReturnValue(d.promise);
    const { result } = renderHook(() => useServerWake(URL));
    await act(async () => {
      vi.advanceTimersByTime(SLOW_AFTER_MS - 100);
    });
    expect(result.current.status).toBe("checking");
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current.status).toBe("waking");
    await act(async () => {
      d.resolve(true);
    });
    expect(result.current.status).toBe("ready");
  });

  it("ensureReady shares the ping already in flight instead of starting another", async () => {
    const d = deferred<boolean>();
    waitForServer.mockReturnValue(d.promise);
    const { result } = renderHook(() => useServerWake(URL));
    let answer: boolean | undefined;
    const waiting = result.current.ensureReady().then((v) => (answer = v));
    expect(waitForServer).toHaveBeenCalledTimes(1);
    expect(answer).toBeUndefined();
    await act(async () => {
      d.resolve(true);
      await waiting;
    });
    expect(answer).toBe(true);
  });

  it("does not ping again while a recent ready answer is still trusted", async () => {
    waitForServer.mockResolvedValue(true);
    const { result } = renderHook(() => useServerWake(URL));
    await act(async () => {});
    expect(result.current.status).toBe("ready");
    await act(async () => {
      vi.advanceTimersByTime(READY_TTL_MS - 1000);
    });
    await expect(result.current.ensureReady()).resolves.toBe(true);
    expect(waitForServer).toHaveBeenCalledTimes(1);
  });

  it("pings again once the ready answer is stale, since an idle server can fall asleep again", async () => {
    waitForServer.mockResolvedValue(true);
    const { result } = renderHook(() => useServerWake(URL));
    await act(async () => {});
    await act(async () => {
      vi.advanceTimersByTime(READY_TTL_MS + 1000);
    });
    await act(async () => {
      await result.current.ensureReady();
    });
    expect(waitForServer).toHaveBeenCalledTimes(2);
  });

  it("reports failed when the server never answers, and a new ensureReady tries again", async () => {
    waitForServer.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { result } = renderHook(() => useServerWake(URL));
    await act(async () => {});
    expect(result.current.status).toBe("failed");
    let answer: boolean | undefined;
    await act(async () => {
      answer = await result.current.ensureReady();
    });
    expect(answer).toBe(true);
    expect(waitForServer).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("ready");
  });

  it("cancels the wait when the page goes away", () => {
    waitForServer.mockReturnValue(new Promise(() => {}));
    const { unmount } = renderHook(() => useServerWake(URL));
    const signal: AbortSignal = waitForServer.mock.calls[0][0].signal;
    expect(signal.aborted).toBe(false);
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it("ignores a late answer from a ping that was aborted (React StrictMode mounts twice in development)", async () => {
    // First ping: we decide when (and how) it finishes. Second ping: the server answers at once.
    let finishFirst!: (ok: boolean) => void;
    waitForServer.mockImplementationOnce(
      () => new Promise<boolean>((resolve) => (finishFirst = resolve)),
    );
    waitForServer.mockResolvedValueOnce(true);
    function Probe() {
      const { status } = useServerWake(URL);
      return createElement("p", null, status);
    }
    const { container } = render(createElement(StrictMode, null, createElement(Probe)));
    await act(async () => {});
    expect(waitForServer).toHaveBeenCalledTimes(2);
    expect(container.textContent).toBe("ready");
    // the aborted first ping now reports "not reachable", after the second already succeeded
    await act(async () => {
      finishFirst(false);
    });
    expect(container.textContent).toBe("ready");
  });
});
