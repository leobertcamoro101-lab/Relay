// The search button, panel and jump-to-message wiring in ChatInterface. The
// search hook is mocked (it has its own tests); MessageList is replaced by a
// stub that exposes the jumpRequest it receives.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

vi.mock("react-router-dom", async () => ({ ...(await vi.importActual<object>("react-router-dom")), useNavigate: () => vi.fn() }));
vi.mock("../../src/hooks/useWebSocket", () => ({ useWebSocket: vi.fn() }));
vi.mock("../../src/hooks/useConversations", () => ({ useConversations: vi.fn() }));
vi.mock("../../src/hooks/useRooms", () => {
  const none: never[] = [];
  return { useRooms: () => ({ rooms: none, loaded: false, createRoom: vi.fn(), deleteRoom: vi.fn(), refreshRooms: vi.fn() }) };
});
vi.mock("../../src/hooks/useMessageSearch", async () => ({
  ...(await vi.importActual<object>("../../src/hooks/useMessageSearch")),
  useMessageSearch: vi.fn(),
}));
vi.mock("../../src/pages/authenticated/Sidebar", () => ({ default: () => <div /> }));
vi.mock("../../src/pages/authenticated/MessageInput", () => ({ default: () => <div /> }));
vi.mock("../../src/pages/authenticated/MessageList", () => ({
  default: ({ jumpRequest }: any) => <div data-testid="list" data-jump={jumpRequest?.id ?? ""} />,
}));

import ChatInterface from "../../src/pages/authenticated/ChatInterface";
import { AuthContext } from "../../src/context/auth-context";
import { useWebSocket } from "../../src/hooks/useWebSocket";
import { useConversations } from "../../src/hooks/useConversations";
import { useMessageSearch } from "../../src/hooks/useMessageSearch";

const me = { id: "me", username: "Alice" };
const found = [
  { id: "on", username: "Zed", text: "hello there", timestamp: 1 },
  { id: "old", username: "Zed", text: "hello again", timestamp: 2 },
];

beforeEach(() => {
  vi.mocked(useWebSocket).mockReturnValue({
    status: "connected", messages: [{ id: "on", text: "hello there", username: "Zed" }], users: [me], onlineCount: 1,
    currentUser: me, currentRoom: "general", typingUsers: [], connect: vi.fn(), sendMessage: vi.fn(),
    sendTyping: vi.fn(), switchRoom: vi.fn(), authError: null, editMessage: vi.fn(), deleteMessage: vi.fn(),
  } as any);
  vi.mocked(useConversations).mockReturnValue({ conversations: [], startConversation: vi.fn(), deleteConversation: vi.fn() } as any);
  vi.mocked(useMessageSearch).mockReturnValue({ query: "hello", setQuery: vi.fn(), results: found, status: "done", reset: vi.fn() } as any);
});

const renderChat = () =>
  render(
    <MemoryRouter>
      <AuthContext.Provider value={{ isLoggedIn: true, userId: "me", name: "Alice", image: null, token: "t", login: vi.fn(), logout: vi.fn(), updateUserInfo: vi.fn() }}>
        <ChatInterface />
      </AuthContext.Provider>
    </MemoryRouter>
  );

describe("Message search in ChatInterface", () => {
  it("is closed until the search button is pressed, then toggles", async () => {
    renderChat();
    const btn = screen.getByRole("button", { name: "Search messages" });
    expect(btn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("search")).not.toBeInTheDocument();
    await userEvent.click(btn);
    expect(screen.getByRole("search")).toBeInTheDocument();
    expect(btn).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(btn);
    expect(screen.queryByRole("search")).not.toBeInTheDocument();
  });

  it("Escape closes the panel and returns focus to the search button", async () => {
    renderChat();
    const btn = screen.getByRole("button", { name: "Search messages" });
    await userEvent.click(btn);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("search")).not.toBeInTheDocument();
    expect(btn).toHaveFocus();
  });

  it("picking a result that is on screen asks the list to jump to it and closes the panel", async () => {
    renderChat();
    await userEvent.click(screen.getByRole("button", { name: "Search messages" }));
    await userEvent.click(screen.getByRole("button", { name: /hello there/i }));
    expect(screen.getByTestId("list")).toHaveAttribute("data-jump", "on");
    expect(screen.queryByRole("search")).not.toBeInTheDocument();
  });

  it("picking an older result that is not loaded does nothing", async () => {
    renderChat();
    await userEvent.click(screen.getByRole("button", { name: "Search messages" }));
    await userEvent.click(screen.getByRole("button", { name: /hello again/i }));
    expect(screen.getByTestId("list")).toHaveAttribute("data-jump", "");
    expect(screen.getByRole("search")).toBeInTheDocument();
  });
});
