import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useMutedRooms } from "../../src/hooks/useMutedRooms";

const ok = (body: unknown = {}) => ({ ok: true, json: async () => body }) as Response;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubEnv("VITE_BACKEND_URL", "http://api.test");
  fetchMock = vi.fn(async () => ok({ rooms: ["tech"] }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("useMutedRooms", () => {
  it("loads the muted rooms with the bearer token", async () => {
    const { result } = renderHook(() => useMutedRooms("tok"));
    await waitFor(() => expect(result.current.isMuted("tech")).toBe(true));
    expect(result.current.isMuted("general")).toBe(false);
    expect(fetchMock).toHaveBeenCalledWith("http://api.test/mutes", { headers: { Authorization: "Bearer tok" } });
  });

  it("does nothing without a token", () => {
    const { result } = renderHook(() => useMutedRooms(null));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.muted.size).toBe(0);
  });

  it("mutes at once and saves it on the server", async () => {
    const { result } = renderHook(() => useMutedRooms("tok"));
    await waitFor(() => expect(result.current.isMuted("tech")).toBe(true));
    fetchMock.mockResolvedValueOnce(ok());
    await act(async () => { await result.current.toggle("general"); });
    expect(result.current.isMuted("general")).toBe(true);
    const [url, init] = fetchMock.mock.calls.at(-1)!;
    expect(url).toBe("http://api.test/mutes/general");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body)).toEqual({ muted: true });
  });

  it("unmutes a muted room", async () => {
    const { result } = renderHook(() => useMutedRooms("tok"));
    await waitFor(() => expect(result.current.isMuted("tech")).toBe(true));
    fetchMock.mockResolvedValueOnce(ok());
    await act(async () => { await result.current.toggle("tech"); });
    expect(result.current.isMuted("tech")).toBe(false);
    expect(JSON.parse(fetchMock.mock.calls.at(-1)![1].body)).toEqual({ muted: false });
  });

  it("puts it back when the server refuses", async () => {
    const { result } = renderHook(() => useMutedRooms("tok"));
    await waitFor(() => expect(result.current.isMuted("tech")).toBe(true));
    fetchMock.mockResolvedValueOnce({ ok: false } as Response);
    await act(async () => { await result.current.toggle("general"); });
    expect(result.current.isMuted("general")).toBe(false);
  });

  it("puts it back when the request fails", async () => {
    const { result } = renderHook(() => useMutedRooms("tok"));
    await waitFor(() => expect(result.current.isMuted("tech")).toBe(true));
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await act(async () => { await result.current.toggle("tech"); });
    expect(result.current.isMuted("tech")).toBe(true);
  });

  it("encodes the room id in the URL", async () => {
    const { result } = renderHook(() => useMutedRooms("tok"));
    await waitFor(() => expect(result.current.isMuted("tech")).toBe(true));
    await act(async () => { await result.current.toggle("dm_a_b"); });
    expect(fetchMock.mock.calls.at(-1)![0]).toBe("http://api.test/mutes/dm_a_b");
  });

  it("survives a failed load", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    const { result } = renderHook(() => useMutedRooms("tok"));
    await act(async () => {});
    expect(result.current.muted.size).toBe(0);
  });
});
