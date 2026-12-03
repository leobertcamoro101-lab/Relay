import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../../src/pages/authenticated/AccountMenu", () => ({ default: () => <div /> }));
vi.mock("../../src/pages/authenticated/UserSearch", () => ({ default: () => <div /> }));

const { default: Sidebar } = await import("../../src/pages/authenticated/Sidebar");
import type { ConversationSummary } from "../../src/types";

const conversations: ConversationSummary[] = [
  { roomId: "dm_a_b", otherUser: { id: "b", firstName: "Bea", lastName: "Bob", image: "" } },
];

function setup() {
  const onDeleteConversation = vi.fn();
  const confirmSpy = vi.spyOn(window, "confirm");
  render(
    <Sidebar
      currentRoom="general"
      onlineCount={1}
      users={[]}
      onSwitchRoom={vi.fn()}
      currentUser={{ id: "me", username: "Alice" }}
      isOpen
      onClose={vi.fn()}
      conversations={conversations}
      onStartConversation={vi.fn()}
      onDeleteConversation={onDeleteConversation}
    />
  );
  return { onDeleteConversation, confirmSpy, user: userEvent.setup() };
}

async function clickDelete(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Options for Bea Bob" }));
  await user.click(screen.getByRole("menuitem", { name: /Delete/ }));
}

describe("Deleting a conversation", () => {
  it("asks in an in-app dialog naming the person, and does not delete yet", async () => {
    const { user, onDeleteConversation, confirmSpy } = setup();
    await clickDelete(user);

    const dialog = screen.getByRole("alertdialog", { name: "Delete this conversation?" });
    expect(dialog).toHaveTextContent("Bea Bob");
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(onDeleteConversation).not.toHaveBeenCalled();
  });

  it("deletes the right conversation when confirmed", async () => {
    const { user, onDeleteConversation } = setup();
    await clickDelete(user);
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(onDeleteConversation).toHaveBeenCalledTimes(1);
    expect(onDeleteConversation).toHaveBeenCalledWith("dm_a_b");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("keeps the conversation when cancelled, and returns focus to its options button", async () => {
    const { user, onDeleteConversation } = setup();
    await clickDelete(user);
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onDeleteConversation).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Options for Bea Bob" })).toHaveFocus();
  });

  it("Escape cancels and returns focus to the options button", async () => {
    const { user, onDeleteConversation } = setup();
    await clickDelete(user);
    await user.keyboard("{Escape}");

    expect(onDeleteConversation).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Options for Bea Bob" })).toHaveFocus();
  });
});
