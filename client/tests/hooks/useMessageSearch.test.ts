import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useMessageSearch } from "../../src/hooks/useMessageSearch";

const sendRequest = vi.fn();
vi.mock("../../src/hooks/useHttpClient", () => ({ useHttpClient: () => ({ sendRequest }) }));

const msg = (id: string, text: string) => ({ id, text, username: "Zed", timestamp: 1 });

beforeEach(() => { vi.useFakeTimers(); sendRequest.mockReset(); });
afterEach(() => vi.useRealTimers());

const type = async (result: any, value: string) => {
  act(() => result.current.setQuery(value));
  await act(async () => { await vi.advanceTimersByTimeAsync(350); });
};

describe("useMessageSearch", () => {
  it("does not search below 2 characters", async () => {
    const { result } = renderHook(() => useMessageSearch("tok", "general"));
    await type(result, " a ");
    expect(sendRequest).not.toHaveBeenCalled();
    expect(result.current.status).toBe("idle");
  });

  it("sends one debounced request for a burst of typing, with room, query and token", async () => {
    sendRequest.mockResolvedValue({ results: [msg("1", "hello")] });
    const { result } = renderHook(() => useMessageSearch("tok", "dm_a_b"));
    act(() => result.current.setQuery("he"));
    act(() => result.current.setQuery("hel"));
    act(() => result.current.setQuery("hello w"));
    expect(result.current.status).toBe("loading");
    await act(async () => { await vi.advanceTimersByTimeAsync(350); });
    expect(sendRequest).toHaveBeenCalledTimes(1);
    const [url, method, body, headers] = sendRequest.mock.calls[0];
    expect(url).toContain("/messages/search?room=dm_a_b&q=hello%20w");
    expect(method).toBe("GET");
    expect(body).toBeNull();
    expect(headers).toEqual({ Authorization: "Bearer tok" });
  });

  it("stores results and marks done", async () => {
    sendRequest.mockResolvedValue({ results: [msg("1", "hello")] });
    const { result } = renderHook(() => useMessageSearch("tok", "general"));
    await type(result, "hello");
    expect(result.current.results).toHaveLength(1);
    expect(result.current.status).toBe("done");
  });

  it("ignores a slow response for an older query", async () => {
    let resolveSlow!: (v: unknown) => void;
    sendRequest
      .mockImplementationOnce(() => new Promise((r) => { resolveSlow = r; }))
      .mockResolvedValueOnce({ results: [msg("2", "new")] });
    const { result } = renderHook(() => useMessageSearch("tok", "general"));
    await type(result, "old");
    await type(result, "new");
    await act(async () => { resolveSlow({ results: [msg("1", "old")] }); });
    expect(result.current.results.map((m) => m.id)).toEqual(["2"]);
  });

  it("reports an error and clears results when the request fails", async () => {
    sendRequest.mockRejectedValue(new Error("x"));
    const { result } = renderHook(() => useMessageSearch("tok", "general"));
    await type(result, "hello");
    expect(result.current.status).toBe("error");
    expect(result.current.results).toEqual([]);
  });

  it("clears the search when the room changes", async () => {
    sendRequest.mockResolvedValue({ results: [msg("1", "hello")] });
    const { result, rerender } = renderHook(({ room }) => useMessageSearch("tok", room), { initialProps: { room: "general" } });
    await type(result, "hello");
    rerender({ room: "tech" });
    expect(result.current.query).toBe("");
    expect(result.current.results).toEqual([]);
    expect(result.current.status).toBe("idle");
  });
});
