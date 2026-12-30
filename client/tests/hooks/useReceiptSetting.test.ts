import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useReceiptSetting } from "../../src/hooks/useReceiptSetting";

const ok = (body: unknown = {}) => ({ ok: true, json: async () => body }) as Response;
const bad = () => ({ ok: false, json: async () => ({}) }) as Response;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubEnv("VITE_BACKEND_URL", "http://api.test");
  fetchMock = vi.fn(async () => ok({ sendReceipts: true }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("useReceiptSetting", () => {
  it("does not load until it is active (menu closed)", () => {
    const { result } = renderHook(() => useReceiptSetting("tok", false));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.sendReceipts).toBeNull();
  });

  it("loads the setting with the bearer token once active", async () => {
    fetchMock.mockResolvedValue(ok({ sendReceipts: false }));
    const { result, rerender } = renderHook(({ a }) => useReceiptSetting("tok", a), { initialProps: { a: false } });
    rerender({ a: true });
    await waitFor(() => expect(result.current.sendReceipts).toBe(false));
    expect(fetchMock).toHaveBeenCalledWith("http://api.test/receipt-settings", { headers: { Authorization: "Bearer tok" } });
  });

  it("loads only once while the token stays the same", async () => {
    const { result, rerender } = renderHook(({ a }) => useReceiptSetting("tok", a), { initialProps: { a: true } });
    await waitFor(() => expect(result.current.sendReceipts).toBe(true));
    rerender({ a: false });
    rerender({ a: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does nothing without a token", () => {
    const { result } = renderHook(() => useReceiptSetting(null, true));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.sendReceipts).toBeNull();
  });

  it("tries again next time if loading failed", async () => {
    fetchMock.mockResolvedValueOnce(bad());
    const { result, rerender } = renderHook(({ a }) => useReceiptSetting("tok", a), { initialProps: { a: true } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(result.current.sendReceipts).toBeNull();
    rerender({ a: false });
    rerender({ a: true });
    await waitFor(() => expect(result.current.sendReceipts).toBe(true));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("toggling updates at once and PATCHes the new value", async () => {
    const { result } = renderHook(() => useReceiptSetting("tok", true));
    await waitFor(() => expect(result.current.sendReceipts).toBe(true));
    fetchMock.mockResolvedValue(ok({ sendReceipts: false }));
    await act(async () => {
      await result.current.toggle();
    });
    expect(result.current.sendReceipts).toBe(false);
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe("http://api.test/receipt-settings");
    expect(init.method).toBe("PATCH");
    expect(init.headers).toEqual({ "Content-Type": "application/json", Authorization: "Bearer tok" });
    expect(JSON.parse(init.body)).toEqual({ sendReceipts: false });
  });

  it("puts the switch back if the server refuses", async () => {
    const { result } = renderHook(() => useReceiptSetting("tok", true));
    await waitFor(() => expect(result.current.sendReceipts).toBe(true));
    fetchMock.mockResolvedValue(bad());
    await act(async () => {
      await result.current.toggle();
    });
    expect(result.current.sendReceipts).toBe(true);
  });

  it("puts the switch back if the request fails (offline)", async () => {
    const { result } = renderHook(() => useReceiptSetting("tok", true));
    await waitFor(() => expect(result.current.sendReceipts).toBe(true));
    fetchMock.mockRejectedValue(new Error("offline"));
    await act(async () => {
      await result.current.toggle();
    });
    expect(result.current.sendReceipts).toBe(true);
  });

  it("ignores a toggle before the setting has loaded", async () => {
    const { result } = renderHook(() => useReceiptSetting("tok", false));
    await act(async () => {
      await result.current.toggle();
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.sendReceipts).toBeNull();
  });
});
