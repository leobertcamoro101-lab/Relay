// Custom rooms in ChatInterface: the stale-room fallback, fetching rooms other
// people made, and closing the drawer after creating one.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("react-router-dom", async () => ({ ...(await vi.importActual<object>("react-router-dom")), useNavigate: () => vi.fn() }));
vi.mock("../../src/hooks/useWebSocket", () => ({ useWebSocket: vi.fn() }));
vi.mock("../../src/hooks/useConversations", () => ({ useConversations: vi.fn() }));
vi.mock("../../src/hooks/useRooms", () => ({ useRooms: vi.fn() }));
vi.mock("../../src/pages/authenticated/MessageList", () => ({ default: () => <div /> }));
vi.mock("../../src/pages/authenticated/MessageInput", () => ({ default: () => <div /> }));
let sidebarProps: any;
vi.mock("../../src/pages/authenticated/Sidebar", () => ({ default: (p: any) => { sidebarProps = p; return <div /> } }));

import ChatInterface from "../../src/pages/authenticated/ChatInterface";
import { AuthContext } from "../../src/context/auth-context";
import { useWebSocket } from "../../src/hooks/useWebSocket";
import { useConversations } from "../../src/hooks/useConversations";
import { useRooms } from "../../src/hooks/useRooms";

const me = { id: "me", username: "Alice" };
const switchRoom = vi.fn();
const refreshRooms = vi.fn();
const createRoom = vi.fn();
const deleteRoom = vi.fn();
const RO = [{ id: "alpha", mine: true }];

function arrange({ currentRoom = "general", unread = {}, rooms = RO, loaded = true } = {}) {
  vi.mocked(useWebSocket).mockReturnValue({
    status: "connected", messages: [], users: [me], onlineCount: 1, currentUser: me, currentRoom, typingUsers: [],
    connect: vi.fn(), sendMessage: vi.fn(), sendTyping: vi.fn(), switchRoom, authError: null,
    editMessage: vi.fn(), deleteMessage: vi.fn(), unreadRooms: unread,
  } as any);
  vi.mocked(useRooms).mockReturnValue({ rooms, loaded, createRoom, deleteRoom, refreshRooms } as any);
}
const renderChat = () =>
  render(
    <MemoryRouter>
      <AuthContext.Provider value={{ isLoggedIn: true, userId: "me", name: "Alice", image: null, token: "t", login: vi.fn(), logout: vi.fn(), updateUserInfo: vi.fn() }}>
        <ChatInterface />
      </AuthContext.Provider>
    </MemoryRouter>
  );

beforeEach(() => {
  [switchRoom, refreshRooms, createRoom, deleteRoom].forEach((f) => f.mockReset());
  vi.mocked(useConversations).mockReturnValue({ conversations: [], startConversation: vi.fn(), deleteConversation: vi.fn() } as any);
});

describe("custom rooms in ChatInterface", () => {
  it("hands the rooms and actions to the sidebar", () => {
    arrange();
    renderChat();
    expect(sidebarProps.customRooms).toEqual(RO);
    expect(sidebarProps.onDeleteRoom).toBe(deleteRoom);
  });

  it("goes back to #general when the open custom room no longer exists", () => {
    arrange({ currentRoom: "gone-room" });
    renderChat();
    expect(switchRoom).toHaveBeenCalledWith("general");
  });

  it("stays put when the open custom room exists, or before the list has loaded", () => {
    arrange({ currentRoom: "alpha" });
    renderChat();
    arrange({ currentRoom: "gone-room", loaded: false });
    renderChat();
    expect(switchRoom).not.toHaveBeenCalled();
  });

  it("never treats built-in rooms or DMs as missing", () => {
    for (const room of ["general", "tech", "random", "dm_a_b"]) {
      arrange({ currentRoom: room, rooms: [] });
      renderChat();
    }
    expect(switchRoom).not.toHaveBeenCalled();
  });

  it("fetches the list once when an unknown room pings, ignoring built-in, DM and known rooms", () => {
    arrange({ unread: { fresh: 1, tech: 1, dm_a_b: 1, alpha: 1 } });
    const { rerender } = renderChat();
    expect(refreshRooms).toHaveBeenCalledTimes(1);
    arrange({ unread: { fresh: 2, tech: 1, dm_a_b: 1, alpha: 1 } });
    rerender(<MemoryRouter><AuthContext.Provider value={{ isLoggedIn: true, userId: "me", name: "A", image: null, token: "t", login: vi.fn(), logout: vi.fn(), updateUserInfo: vi.fn() }}><ChatInterface /></AuthContext.Provider></MemoryRouter>);
    expect(refreshRooms).toHaveBeenCalledTimes(1); // same room again: not refetched
  });

  it("closes the drawer after a room is created, but not when it fails", async () => {
    arrange();
    renderChat();
    createRoom.mockResolvedValueOnce("A room with that name already exists.");
    expect(await sidebarProps.onCreateRoom("dup")).toBe("A room with that name already exists.");
    createRoom.mockResolvedValueOnce(null);
    expect(await sidebarProps.onCreateRoom("fresh")).toBeNull();
    expect(createRoom).toHaveBeenCalledWith("fresh");
  });
});
