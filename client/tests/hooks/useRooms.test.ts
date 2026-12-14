import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useRooms } from "../../src/hooks/useRooms";

const sendRequest = vi.fn();
vi.mock("../../src/hooks/useHttpClient", () => ({ useHttpClient: () => ({ sendRequest }) }));

const switchRoom = vi.fn();
const setup = (currentRoom = "general") => renderHook(() => useRooms("tok", currentRoom, switchRoom, "general"));

beforeEach(() => {
  sendRequest.mockReset();
  switchRoom.mockReset();
  sendRequest.mockResolvedValue({ rooms: [{ id: "alpha", mine: true }, { id: "beta", mine: false }] });
});

describe("useRooms", () => {
  it("loads the list on mount with the token", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.rooms).toHaveLength(2);
    const [url, method, , headers] = sendRequest.mock.calls[0];
    expect(url).toContain("/rooms");
    expect(method).toBe("GET");
    expect(headers).toEqual({ Authorization: "Bearer tok" });
  });

  it("refetches when the tab regains focus, but not while hidden", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.loaded).toBe(true));
    sendRequest.mockClear();
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    act(() => { window.dispatchEvent(new Event("focus")); });
    expect(sendRequest).not.toHaveBeenCalled();
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    act(() => { window.dispatchEvent(new Event("focus")); });
    await waitFor(() => expect(sendRequest).toHaveBeenCalledTimes(1));
  });

  it("creates a room, adds it, switches to it and resolves null", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.loaded).toBe(true));
    sendRequest.mockResolvedValueOnce({ room: { id: "gamma", mine: true } });
    let outcome: string | null = "pending";
    await act(async () => { outcome = await result.current.createRoom("Gamma"); });
    expect(outcome).toBeNull();
    expect(result.current.rooms.map((r) => r.id)).toContain("gamma");
    expect(switchRoom).toHaveBeenCalledWith("gamma");
    const call = sendRequest.mock.calls.at(-1)!;
    expect(call[1]).toBe("POST");
    expect(JSON.parse(call[2])).toEqual({ name: "Gamma" });
  });

  it("rejects a bad or duplicate name without calling the server", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.loaded).toBe(true));
    sendRequest.mockClear();
    let bad: string | null = null, dup: string | null = null;
    await act(async () => { bad = await result.current.createRoom("bad name!"); dup = await result.current.createRoom("Alpha"); });
    expect(bad).toMatch(/letters, numbers/i);
    expect(dup).toMatch(/already exists/i);
    expect(sendRequest).not.toHaveBeenCalled();
    expect(switchRoom).not.toHaveBeenCalled();
  });

  it("returns the server's message when creating fails", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.loaded).toBe(true));
    sendRequest.mockRejectedValueOnce(new Error("You can create up to 5 rooms. Delete one first."));
    let outcome: string | null = null;
    await act(async () => { outcome = await result.current.createRoom("another"); });
    expect(outcome).toBe("You can create up to 5 rooms. Delete one first.");
    expect(switchRoom).not.toHaveBeenCalled();
  });

  it("deletes a room and leaves it if it was the open one", async () => {
    const { result } = setup("alpha");
    await waitFor(() => expect(result.current.loaded).toBe(true));
    sendRequest.mockResolvedValueOnce({});
    await act(async () => { await result.current.deleteRoom("alpha"); });
    expect(result.current.rooms.map((r) => r.id)).toEqual(["beta"]);
    expect(switchRoom).toHaveBeenCalledWith("general");
    expect(sendRequest.mock.calls.at(-1)![0]).toContain("/rooms/alpha");
    expect(sendRequest.mock.calls.at(-1)![1]).toBe("DELETE");
  });

  it("keeps the room when the delete fails", async () => {
    const { result } = setup("alpha");
    await waitFor(() => expect(result.current.loaded).toBe(true));
    sendRequest.mockRejectedValueOnce(new Error("x"));
    await act(async () => { await result.current.deleteRoom("alpha"); });
    expect(result.current.rooms.map((r) => r.id)).toContain("alpha");
    expect(switchRoom).not.toHaveBeenCalled();
  });
});
