// The header mute button, and that muted chats vanish from dots / title / notifications.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import userEvent from "@testing-library/user-event";

vi.mock("react-router-dom", async () => ({ ...(await vi.importActual<object>("react-router-dom")), useNavigate: () => vi.fn() }));
vi.mock("../../src/hooks/useWebSocket", () => ({ useWebSocket: vi.fn() }));
vi.mock("../../src/hooks/useConversations", () => ({ useConversations: vi.fn() }));
vi.mock("../../src/hooks/usePushSync", () => ({ usePushSync: vi.fn() }));
vi.mock("../../src/utils/push", () => ({ unsubscribePush: vi.fn(async () => {}) }));
vi.mock("../../src/hooks/useRooms", () => {
  const none: never[] = [];
  return { useRooms: () => ({ rooms: none, loaded: false, createRoom: vi.fn(), deleteRoom: vi.fn(), refreshRooms: vi.fn() }) };
});
const sidebar = vi.fn((_: any) => <div />);
vi.mock("../../src/pages/authenticated/Sidebar", () => ({ default: (p: any) => sidebar(p) }));
vi.mock("../../src/pages/authenticated/MessageInput", () => ({ default: () => <div /> }));
vi.mock("../../src/pages/authenticated/MessageList", () => ({ default: () => <div /> }));
const mutedState = { muted: new Set<string>(), toggle: vi.fn() };
vi.mock("../../src/hooks/useMutedRooms", () => ({
  useMutedRooms: () => ({ muted: mutedState.muted, isMuted: (r: string) => mutedState.muted.has(r), toggle: mutedState.toggle }),
}));
const title = vi.fn();
vi.mock("../../src/hooks/useUnreadTitle", () => ({ useUnreadTitle: (u: unknown) => title(u) }));
const notif = vi.fn();
vi.mock("../../src/hooks/useMessageNotifications", () => ({ useMessageNotifications: (a: unknown) => notif(a) }));

import ChatInterface from "../../src/pages/authenticated/ChatInterface";
import { AuthContext } from "../../src/context/auth-context";
import { useWebSocket } from "../../src/hooks/useWebSocket";
import { useConversations } from "../../src/hooks/useConversations";

const me = { id: "me", username: "Alice" };
const unread = { tech: 2, general: 1 };
const ws = { mentionRooms: {} as Record<string, true> };

beforeEach(() => {
  sidebar.mockClear(); title.mockClear(); notif.mockClear(); mutedState.toggle.mockClear();
  mutedState.muted = new Set();
  ws.mentionRooms = {};
  vi.mocked(useWebSocket).mockReturnValue({
    status: "connected", messages: [], users: [me], onlineCount: 1, currentUser: me, currentRoom: "general",
    typingUsers: [], connect: vi.fn(), sendMessage: vi.fn(), sendTyping: vi.fn(), switchRoom: vi.fn(), authError: null,
    editMessage: vi.fn(), deleteMessage: vi.fn(), unreadRooms: unread, roomActivity: {}, mentionRooms: ws.mentionRooms,
  } as any);
  vi.mocked(useConversations).mockReturnValue({ conversations: [], startConversation: vi.fn(), deleteConversation: vi.fn() } as any);
});

const renderChat = () =>
  render(
    <MemoryRouter>
      <AuthContext.Provider value={{ isLoggedIn: true, userId: "me", name: "Alice", image: null, token: "t", login: vi.fn(), logout: vi.fn(), updateUserInfo: vi.fn() }}>
        <ChatInterface />
      </AuthContext.Provider>
    </MemoryRouter>
  );

describe("ChatInterface mute", () => {
  it("the header button mutes the open room", async () => {
    renderChat();
    const btn = screen.getByRole("button", { name: "Mute # general" });
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    await userEvent.click(btn);
    expect(mutedState.toggle).toHaveBeenCalledWith("general");
  });
  it("shows Unmute when the room is muted", () => {
    mutedState.muted = new Set(["general"]);
    renderChat();
    expect(screen.getByRole("button", { name: "Unmute # general" }).getAttribute("aria-pressed")).toBe("true");
  });
  it("passes all unread through when nothing is muted", () => {
    renderChat();
    expect(title).toHaveBeenLastCalledWith(unread);
    expect(notif.mock.lastCall![0].unreadRooms).toEqual(unread);
    expect(sidebar.mock.lastCall![0].unread).toEqual(unread);
  });
  it("hides muted rooms from the tab title, notifications and sidebar dots", () => {
    mutedState.muted = new Set(["tech"]);
    renderChat();
    expect(title).toHaveBeenLastCalledWith({ general: 1 });
    expect(notif.mock.lastCall![0].unreadRooms).toEqual({ general: 1 });
    expect(sidebar.mock.lastCall![0].unread).toEqual({ general: 1 });
    expect(sidebar.mock.lastCall![0].muted.has("tech")).toBe(true);
  });
  it("a muted room still shows when someone @mentioned you in it", () => {
    mutedState.muted = new Set(["tech"]);
    Object.assign(ws.mentionRooms, { tech: true });
    renderChat();
    expect(title).toHaveBeenLastCalledWith(unread);
    expect(sidebar.mock.lastCall![0].unread).toEqual(unread);
  });
});
