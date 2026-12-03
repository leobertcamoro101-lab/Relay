import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

const sendRequest = vi.fn();

// useConversations.ts imports `useHttpClient` from "./useHttpClient" — mocking
// it here isolates the hook under test from fetch/AbortController/the
// LoadingContext it would otherwise need a provider for.
vi.mock("../../src/hooks/useHttpClient.ts", () => ({
  useHttpClient: () => ({ sendRequest }),
}));

const { useConversations } = await import("../../src/hooks/useConversations");

beforeEach(() => {
  sendRequest.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useConversations", () => {
  it("fetches the conversation list on mount when a token is present", async () => {
    sendRequest.mockResolvedValueOnce({
      conversations: [{ roomId: "dm_a_b", otherUser: null }],
    });
    const switchRoom = vi.fn();

    const { result } = renderHook(() => useConversations("tok", "general", switchRoom, "general"));

    await waitFor(() => expect(result.current.conversations).toHaveLength(1));
    expect(sendRequest).toHaveBeenCalledWith(
      expect.stringContaining("/conversations"),
      "GET",
      null,
      { Authorization: "Bearer tok" },
    );
  });

  it("does not fetch anything when there is no token yet", () => {
    const switchRoom = vi.fn();
    renderHook(() => useConversations(null, "general", switchRoom, "general"));
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it("starts a conversation, refetches the list, and switches to the new room", async () => {
    sendRequest
      .mockResolvedValueOnce({ conversations: [] }) // initial mount fetch
      .mockResolvedValueOnce({ roomId: "dm_new_room" }) // POST /conversations
      .mockResolvedValueOnce({ conversations: [{ roomId: "dm_new_room", otherUser: null }] }); // refetch
    const switchRoom = vi.fn();

    const { result } = renderHook(() => useConversations("tok", "general", switchRoom, "general"));
    await waitFor(() => expect(sendRequest).toHaveBeenCalledTimes(1));

    await act(async () => {
      await result.current.startConversation("other-user-id");
    });

    expect(sendRequest).toHaveBeenCalledWith(
      expect.stringContaining("/conversations"),
      "POST",
      JSON.stringify({ otherUserId: "other-user-id" }),
      { Authorization: "Bearer tok", "Content-Type": "application/json" },
    );
    expect(switchRoom).toHaveBeenCalledWith("dm_new_room");
  });

  it("deletes the conversation and removes it from the list", async () => {
    sendRequest.mockResolvedValueOnce({ conversations: [{ roomId: "dm_a_b", otherUser: null }] });
    const switchRoom = vi.fn();

    const { result } = renderHook(() => useConversations("tok", "dm_a_b", switchRoom, "general"));
    await waitFor(() => expect(result.current.conversations).toHaveLength(1));

    sendRequest.mockResolvedValueOnce({ message: "Conversation deleted." });

    await act(async () => {
      await result.current.deleteConversation("dm_a_b");
    });

    expect(sendRequest).toHaveBeenLastCalledWith(
      expect.stringContaining("/conversations/dm_a_b"),
      "DELETE",
      null,
      { Authorization: "Bearer tok" },
    );
    expect(result.current.conversations).toHaveLength(0);
    // deleting the room you're currently in falls back to the fallback room
    expect(switchRoom).toHaveBeenCalledWith("general");
  });

  it("deletes without asking: confirmation is the caller's job (Sidebar's dialog)", async () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    sendRequest.mockResolvedValueOnce({ conversations: [{ roomId: "dm_a_b", otherUser: null }] });
    const switchRoom = vi.fn();

    const { result } = renderHook(() => useConversations("tok", "general", switchRoom, "general"));
    await waitFor(() => expect(result.current.conversations).toHaveLength(1));

    sendRequest.mockResolvedValueOnce({ message: "Conversation deleted." });
    await act(async () => {
      await result.current.deleteConversation("dm_a_b");
    });

    expect(confirmSpy).not.toHaveBeenCalled();
    expect(result.current.conversations).toHaveLength(0);
    // not the current room, so no room switch
    expect(switchRoom).not.toHaveBeenCalled();
  });
});
