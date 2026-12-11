import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";

const showNotification = vi.fn((_title: string, _options?: any) => true);
let enabled = true;
vi.mock("../../src/utils/notifications", () => ({
  showNotification: (...a: unknown[]) => (showNotification as any)(...a),
  isEnabled: () => enabled,
}));
import { useMessageNotifications } from "../../src/hooks/useMessageNotifications";

const setHidden = (hidden: boolean) => Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
const conversations: any[] = [{ roomId: "dm_a_b", otherUser: { id: "b", firstName: "Alan", lastName: "Elliott" } }];

const base = {
  ready: true,
  unreadRooms: {} as Record<string, number>,
  messages: [] as any[],
  currentRoom: "general",
  currentUserId: "me",
  conversations,
  onOpenRoom: vi.fn(),
};

beforeEach(() => { showNotification.mockClear(); base.onOpenRoom.mockClear(); enabled = true; setHidden(true); });
afterEach(() => setHidden(false));

describe("useMessageNotifications", () => {
  it("does not notify for unread state loaded on join", () => {
    const { rerender } = renderHook((p) => useMessageNotifications(p), { initialProps: { ...base, ready: false } });
    rerender({ ...base, ready: true, unreadRooms: { tech: 3 } });
    expect(showNotification).not.toHaveBeenCalled();
  });

  it("notifies with the sender and text for the open room while the tab is hidden", () => {
    const { rerender } = renderHook((p) => useMessageNotifications(p), { initialProps: base });
    rerender({ ...base, unreadRooms: { general: 1 }, messages: [{ id: "1", userId: "z", username: "Zed", text: "hello there" }] });
    expect(showNotification).toHaveBeenCalledWith("# general", expect.objectContaining({ body: "Zed: hello there", tag: "general" }));
  });

  it("uses the sender's name as the title in a direct message", () => {
    const props = { ...base, currentRoom: "dm_a_b" };
    const { rerender } = renderHook((p) => useMessageNotifications(p), { initialProps: props });
    rerender({ ...props, unreadRooms: { dm_a_b: 1 }, messages: [{ id: "1", userId: "b", username: "Alan Elliott", text: "ping" }] });
    expect(showNotification).toHaveBeenCalledWith("Alan Elliott", expect.objectContaining({ body: "ping" }));
  });

  it("describes an attachment-only message", () => {
    const { rerender } = renderHook((p) => useMessageNotifications(p), { initialProps: base });
    rerender({ ...base, unreadRooms: { general: 1 }, messages: [{ id: "1", userId: "z", username: "Zed", text: "", attachment: { name: "a.pdf" } }] });
    expect(showNotification.mock.calls[0][1]).toEqual(expect.objectContaining({ body: "Zed: 📎 a.pdf" }));
  });

  it("ignores my own and system messages when picking the text", () => {
    const { rerender } = renderHook((p) => useMessageNotifications(p), { initialProps: base });
    rerender({
      ...base, unreadRooms: { general: 1 },
      messages: [{ id: "1", userId: "z", username: "Zed", text: "from zed" }, { id: "2", userId: "me", username: "Me", text: "mine" }, { type: "SYSTEM", text: "x joined" }],
    });
    expect(showNotification.mock.calls[0][1]).toEqual(expect.objectContaining({ body: "Zed: from zed" }));
  });

  it("gives other rooms a generic message, never their text", () => {
    const { rerender } = renderHook((p) => useMessageNotifications(p), { initialProps: base });
    rerender({ ...base, unreadRooms: { tech: 1, dm_a_b: 1 } });
    expect(showNotification).toHaveBeenCalledWith("# tech", expect.objectContaining({ body: "New message", tag: "tech" }));
    expect(showNotification).toHaveBeenCalledWith("Alan Elliott", expect.objectContaining({ body: "New message", tag: "dm_a_b" }));
  });

  it("notifies again when the count rises, but not when it falls", () => {
    const { rerender } = renderHook((p) => useMessageNotifications(p), { initialProps: { ...base, unreadRooms: { tech: 1 } as Record<string, number> } });
    rerender({ ...base, unreadRooms: { tech: 2 } });
    expect(showNotification).toHaveBeenCalledTimes(1);
    rerender({ ...base, unreadRooms: {} });
    expect(showNotification).toHaveBeenCalledTimes(1);
  });

  it("stays quiet while the tab is visible", () => {
    setHidden(false);
    const { rerender } = renderHook((p) => useMessageNotifications(p), { initialProps: base });
    rerender({ ...base, unreadRooms: { tech: 1 } });
    expect(showNotification).not.toHaveBeenCalled();
  });

  it("stays quiet when notifications are off", () => {
    enabled = false;
    const { rerender } = renderHook((p) => useMessageNotifications(p), { initialProps: base });
    rerender({ ...base, unreadRooms: { tech: 1 } });
    expect(showNotification).not.toHaveBeenCalled();
  });

  it("clicking a notification opens that room", () => {
    const { rerender } = renderHook((p) => useMessageNotifications(p), { initialProps: base });
    rerender({ ...base, unreadRooms: { tech: 1 } });
    (showNotification.mock.calls[0] as any)[1].onClick();
    expect(base.onOpenRoom).toHaveBeenCalledWith("tech");
  });

  it("re-baselines after a reconnect so old unread is not announced", () => {
    const { rerender } = renderHook((p) => useMessageNotifications(p), { initialProps: { ...base, unreadRooms: { tech: 1 } as Record<string, number> } });
    rerender({ ...base, ready: false, unreadRooms: { tech: 1 } });
    rerender({ ...base, ready: true, unreadRooms: { tech: 4 } });
    expect(showNotification).not.toHaveBeenCalled();
  });
});
