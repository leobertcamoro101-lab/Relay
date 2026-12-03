import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MessageList from "../../src/pages/authenticated/MessageList";
import ReactionPicker from "../../src/pages/authenticated/ReactionPicker";
import Sidebar from "../../src/pages/authenticated/Sidebar";
import type { ChatMessage } from "../../src/types";

vi.mock("../../src/pages/authenticated/AccountMenu", () => ({
  default: () => <div data-testid="account-menu" />,
}));
vi.mock("../../src/pages/authenticated/UserSearch", () => ({
  default: () => <div data-testid="user-search" />,
}));

describe("ReactionPicker keyboard support", () => {
  it("moves focus to the first emoji when opened", async () => {
    const user = userEvent.setup();
    render(<ReactionPicker onPick={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Add reaction" }));

    const items = screen.getAllByRole("menuitem");
    expect(items[0]).toHaveFocus();
  });

  it("moves between emoji with the arrow keys, wrapping at both ends", async () => {
    const user = userEvent.setup();
    render(<ReactionPicker onPick={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Add reaction" }));
    const items = screen.getAllByRole("menuitem");

    await user.keyboard("{ArrowRight}");
    expect(items[1]).toHaveFocus();

    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(items[items.length - 1]).toHaveFocus(); // wrapped backwards

    await user.keyboard("{ArrowRight}");
    expect(items[0]).toHaveFocus(); // wrapped forwards
  });

  it("jumps with Home and End", async () => {
    const user = userEvent.setup();
    render(<ReactionPicker onPick={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Add reaction" }));
    const items = screen.getAllByRole("menuitem");

    await user.keyboard("{End}");
    expect(items[items.length - 1]).toHaveFocus();
    await user.keyboard("{Home}");
    expect(items[0]).toHaveFocus();
  });

  it("picks the focused emoji with Enter", async () => {
    const onPick = vi.fn();
    const user = userEvent.setup();
    render(<ReactionPicker onPick={onPick} />);
    await user.click(screen.getByRole("button", { name: "Add reaction" }));
    const second = screen.getAllByRole("menuitem")[1];

    await user.keyboard("{ArrowRight}{Enter}");

    expect(onPick).toHaveBeenCalledTimes(1);
    expect(second.getAttribute("aria-label")).toContain(onPick.mock.calls[0][0]);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("closes on Escape and returns focus to the Add reaction button", async () => {
    const user = userEvent.setup();
    render(<ReactionPicker onPick={vi.fn()} />);
    const trigger = screen.getByRole("button", { name: "Add reaction" });
    await user.click(trigger);

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});

describe("Message options menu keyboard support", () => {
  // jsdom has no scrollIntoView; MessageList calls it to follow new messages
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  const message = { id: "m1", userId: "u1", username: "me", text: "hello", timestamp: Date.now() } as ChatMessage;

  function setup() {
    render(
      <MessageList
        messages={[message]}
        currentUser={{ id: "u1", username: "me" }}
        typingUsers={[]}
        onEditMessage={vi.fn()}
        onDeleteMessage={vi.fn()}
      />
    );
    return userEvent.setup();
  }

  it("focuses Edit when opened, and ArrowDown/ArrowUp cycle Edit and Delete", async () => {
    const user = setup();
    await user.click(screen.getByRole("button", { name: "Message options" }));

    const [edit, del] = screen.getAllByRole("menuitem");
    expect(edit).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(del).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(edit).toHaveFocus(); // wraps
    await user.keyboard("{ArrowUp}");
    expect(del).toHaveFocus();
  });

  it("closes on Escape and returns focus to the options button", async () => {
    const user = setup();
    const trigger = screen.getByRole("button", { name: "Message options" });
    await user.click(trigger);

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("menu", { name: "Message actions" })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("closes when Tab moves focus away", async () => {
    const user = setup();
    await user.click(screen.getByRole("button", { name: "Message options" }));

    await user.keyboard("{Tab}");

    expect(screen.queryByRole("menu", { name: "Message actions" })).not.toBeInTheDocument();
  });

  it("reports its open state through aria-expanded", async () => {
    const user = setup();
    const trigger = screen.getByRole("button", { name: "Message options" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
  });
});

describe("Conversation options menu keyboard support", () => {
  const conversations = [
    { roomId: "dm_a_b", otherUser: { id: "b", firstName: "Bea", lastName: "Bob", image: "" } },
  ];

  function setup(onDeleteConversation = vi.fn()) {
    render(
      <Sidebar
        currentRoom="general"
        onlineCount={1}
        users={[{ id: "a", username: "Me" }]}
        onSwitchRoom={vi.fn()}
        currentUser={{ id: "a", username: "Me" }}
        isOpen={false}
        onClose={vi.fn()}
        conversations={conversations}
        onStartConversation={vi.fn()}
        onDeleteConversation={onDeleteConversation}
      />
    );
    return { user: userEvent.setup(), onDeleteConversation };
  }

  it("can be opened with the keyboard, focuses Delete, and Escape returns focus", async () => {
    const { user } = setup();
    const trigger = screen.getByRole("button", { name: /Options for/ });

    trigger.focus();
    await user.keyboard("{Enter}");

    expect(screen.getByRole("menuitem", { name: /Delete/ })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menuitem", { name: /Delete/ })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("deleting with the keyboard asks first, then calls onDeleteConversation", async () => {
    const { user, onDeleteConversation } = setup();
    screen.getByRole("button", { name: /Options for/ }).focus();
    await user.keyboard("{Enter}"); // open menu
    await user.keyboard("{Enter}"); // choose Delete

    // The dialog opens with Cancel focused; nothing is deleted yet.
    expect(screen.getByRole("alertdialog", { name: "Delete this conversation?" })).toBeInTheDocument();
    expect(onDeleteConversation).not.toHaveBeenCalled();

    await user.tab(); // Cancel -> Delete
    await user.keyboard("{Enter}");

    expect(onDeleteConversation).toHaveBeenCalledWith("dm_a_b");
  });
});
