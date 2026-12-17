// What a tapped push notification does in ChatInterface: ?room= on a fresh
// window, and a postMessage from the service worker when Relay is already open.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import userEvent from "@testing-library/user-event";

vi.mock("react-router-dom", async () => ({ ...(await vi.importActual<object>("react-router-dom")), useNavigate: () => vi.fn() }));
vi.mock("../../src/hooks/useWebSocket", () => ({ useWebSocket: vi.fn() }));
vi.mock("../../src/hooks/useConversations", () => ({ useConversations: vi.fn() }));
vi.mock("../../src/hooks/usePushSync", () => ({ usePushSync: vi.fn() }));
const unsubscribePush = vi.fn(async () => {});
vi.mock("../../src/utils/push", () => ({ unsubscribePush: (t: unknown) => unsubscribePush(t) }));
vi.mock("../../src/hooks/useRooms", () => {
  const none: never[] = [];
  return { useRooms: () => ({ rooms: none, loaded: false, createRoom: vi.fn(), deleteRoom: vi.fn(), refreshRooms: vi.fn() }) };
});
vi.mock("../../src/pages/authenticated/Sidebar", () => ({ default: () => <div /> }));
vi.mock("../../src/pages/authenticated/MessageInput", () => ({ default: () => <div /> }));
vi.mock("../../src/pages/authenticated/MessageList", () => ({ default: () => <div /> }));

import ChatInterface from "../../src/pages/authenticated/ChatInterface";
import { AuthContext } from "../../src/context/auth-context";
import { useWebSocket } from "../../src/hooks/useWebSocket";
import { useConversations } from "../../src/hooks/useConversations";
import { usePushSync } from "../../src/hooks/usePushSync";

const connect = vi.fn();
const switchRoom = vi.fn();
const me = { id: "me", username: "Alice" };
let sw: EventTarget;

beforeEach(() => {
  connect.mockClear(); switchRoom.mockClear(); logout.mockClear(); unsubscribePush.mockClear();
  sessionStorage.clear();
  sw = new EventTarget();
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: sw });
  vi.mocked(useWebSocket).mockReturnValue({
    status: "disconnected", messages: [], users: [me], onlineCount: 1, currentUser: me, currentRoom: "general",
    typingUsers: [], connect, sendMessage: vi.fn(), sendTyping: vi.fn(), switchRoom, authError: null,
    editMessage: vi.fn(), deleteMessage: vi.fn(),
  } as any);
  vi.mocked(useConversations).mockReturnValue({ conversations: [], startConversation: vi.fn(), deleteConversation: vi.fn() } as any);
});
afterEach(() => {
  delete (navigator as any).serviceWorker;
  window.history.replaceState(null, "", "/");
});

const logout = vi.fn();
const renderChat = () =>
  render(
    <MemoryRouter>
      <AuthContext.Provider value={{ isLoggedIn: true, userId: "me", name: "Alice", image: null, token: "t", login: vi.fn(), logout, updateUserInfo: vi.fn() }}>
        <ChatInterface />
      </AuthContext.Provider>
    </MemoryRouter>
  );
const post = (data: unknown) => act(() => { sw.dispatchEvent(new MessageEvent("message", { data })); });

describe("opening a room from a notification", () => {
  it("?room= makes the first connection start in that room, and is removed from the URL", () => {
    window.history.replaceState(null, "", "/relay?room=dm_a_b&x=1");
    renderChat();
    expect(connect).toHaveBeenCalledWith("t", "dm_a_b");
    expect(window.location.search).toBe("?x=1");
  });
  it("ignores a malformed room but still cleans the URL", () => {
    window.history.replaceState(null, "", "/relay?room=%3Cscript%3E");
    renderChat();
    expect(connect).toHaveBeenCalledWith("t", "general");
    expect(window.location.search).toBe("");
  });
  it("without the param connects to the default room", () => {
    renderChat();
    expect(connect).toHaveBeenCalledWith("t", "general");
  });
  it("switches room when the service worker says to", () => {
    renderChat();
    post({ type: "relay:open-room", room: "tech" });
    expect(switchRoom).toHaveBeenCalledWith("tech");
  });
  it.each([
    [{ type: "other", room: "tech" }], [{ type: "relay:open-room", room: "bad room" }],
    [{ type: "relay:open-room" }], [null], ["str"],
  ])("ignores %j", (data) => {
    renderChat();
    post(data);
    expect(switchRoom).not.toHaveBeenCalled();
  });
  it("syncs the push subscription with the signed-in token", () => {
    renderChat();
    expect(usePushSync).toHaveBeenCalledWith("t");
  });
});

describe("logging out of ChatInterface", () => {
  it("the header Log out button drops this device's push subscription (with the token) first", async () => {
    const order: string[] = [];
    unsubscribePush.mockImplementation(async () => { order.push("unsub"); });
    logout.mockImplementation(() => { order.push("logout"); });
    vi.mocked(useWebSocket).mockReturnValue({ ...vi.mocked(useWebSocket)(undefined as any), status: "connected" } as any);
    renderChat();
    await userEvent.click(document.querySelector('[title="Log out"]') as HTMLElement);
    expect(unsubscribePush).toHaveBeenCalledWith("t");
    expect(order).toEqual(["unsub", "logout"]);
  });
});
