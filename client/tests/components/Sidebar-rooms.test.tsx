import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../../src/pages/authenticated/AccountMenu", () => ({ default: () => <div /> }));
vi.mock("../../src/pages/authenticated/UserSearch", () => ({ default: () => <div /> }));
const { default: Sidebar } = await import("../../src/pages/authenticated/Sidebar");
import type { CustomRoom } from "../../src/types";

const rooms: CustomRoom[] = [{ id: "mine-room", mine: true }, { id: "their-room", mine: false }];

function setup(over: Partial<React.ComponentProps<typeof Sidebar>> = {}) {
  const props = {
    currentRoom: "general", onlineCount: 1, users: [], onSwitchRoom: vi.fn(),
    currentUser: { id: "me", username: "Alice" }, isOpen: true, onClose: vi.fn(),
    conversations: [], onStartConversation: vi.fn(), onDeleteConversation: vi.fn(),
    customRooms: rooms, onCreateRoom: vi.fn(async () => null as string | null), onDeleteRoom: vi.fn(), ...over,
  };
  render(<Sidebar {...props} />);
  return { ...props, user: userEvent.setup() };
}

describe("Sidebar custom rooms", () => {
  it("lists built-in and custom rooms, and switches to a custom one", async () => {
    const p = setup();
    expect(screen.getByRole("button", { name: "# general" })).toBeInTheDocument();
    await p.user.click(screen.getByRole("button", { name: "# their-room" }));
    expect(p.onSwitchRoom).toHaveBeenCalledWith("their-room");
  });

  it("marks the open custom room as current and does not re-switch to it", async () => {
    const p = setup({ currentRoom: "their-room" });
    const row = screen.getByRole("button", { name: "# their-room" });
    expect(row).toHaveAttribute("aria-current", "true");
    await p.user.click(row);
    expect(p.onSwitchRoom).not.toHaveBeenCalled();
  });

  it("shows an unread dot on a custom room", () => {
    setup({ unread: { "their-room": 2 } });
    const row = screen.getByRole("button", { name: /# their-room/ });
    expect(row).toContainElement(screen.getByRole("img", { name: "Unread messages" }));
  });

  it("offers delete only on rooms you created", () => {
    setup();
    expect(screen.getByRole("button", { name: "Delete room mine-room" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete room their-room" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete room (general|tech|random)/ })).not.toBeInTheDocument();
  });

  it("asks first, then deletes only after confirming", async () => {
    const p = setup();
    await p.user.click(screen.getByRole("button", { name: "Delete room mine-room" }));
    expect(screen.getByRole("alertdialog", { name: "Delete # mine-room?" })).toBeInTheDocument();
    expect(p.onDeleteRoom).not.toHaveBeenCalled();
    await p.user.click(screen.getByRole("button", { name: "Delete" }));
    expect(p.onDeleteRoom).toHaveBeenCalledWith("mine-room");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("cancelling the delete changes nothing", async () => {
    const p = setup();
    await p.user.click(screen.getByRole("button", { name: "Delete room mine-room" }));
    await p.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(p.onDeleteRoom).not.toHaveBeenCalled();
  });

  it("opens the create dialog from the + button and creates a room", async () => {
    const p = setup();
    await p.user.click(screen.getByRole("button", { name: "Create a room" }));
    await p.user.type(screen.getByLabelText("Room name"), "new-room{Enter}");
    expect(p.onCreateRoom).toHaveBeenCalledWith("new-room");
  });

  it("hides the + button when creating is not offered", () => {
    setup({ onCreateRoom: undefined });
    expect(screen.queryByRole("button", { name: "Create a room" })).not.toBeInTheDocument();
  });

  it("works unchanged without any custom-room props", () => {
    setup({ customRooms: undefined, onCreateRoom: undefined, onDeleteRoom: undefined });
    expect(screen.getByRole("button", { name: "# tech" })).toBeInTheDocument();
  });
});
