import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MessageList from "../../src/pages/authenticated/MessageList";
import type { ChatMessage } from "../../src/types";

const message = { id: "m1", userId: "u1", username: "me", text: "hello", timestamp: Date.now() } as ChatMessage;

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn(); // jsdom has none
});

function setup() {
  const onDeleteMessage = vi.fn();
  const confirmSpy = vi.spyOn(window, "confirm");
  render(
    <MessageList
      messages={[message]}
      currentUser={{ id: "u1", username: "me" }}
      typingUsers={[]}
      onEditMessage={vi.fn()}
      onDeleteMessage={onDeleteMessage}
    />
  );
  return { onDeleteMessage, confirmSpy, user: userEvent.setup() };
}

async function clickDelete(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Message options" }));
  await user.click(screen.getByRole("menuitem", { name: /Delete/ }));
}

describe("Deleting a message", () => {
  it("asks in an in-app dialog, not window.confirm, and does not delete yet", async () => {
    const { user, onDeleteMessage, confirmSpy } = setup();

    await clickDelete(user);

    expect(screen.getByRole("alertdialog", { name: "Delete this message?" })).toBeInTheDocument();
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(onDeleteMessage).not.toHaveBeenCalled();
  });

  it("deletes the message when confirmed, and closes the dialog", async () => {
    const { user, onDeleteMessage } = setup();
    await clickDelete(user);

    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(onDeleteMessage).toHaveBeenCalledTimes(1);
    expect(onDeleteMessage).toHaveBeenCalledWith("m1");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("keeps the message when cancelled", async () => {
    const { user, onDeleteMessage } = setup();
    await clickDelete(user);

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onDeleteMessage).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("keeps the message when Escape is pressed", async () => {
    const { user, onDeleteMessage } = setup();
    await clickDelete(user);

    await user.keyboard("{Escape}");

    expect(onDeleteMessage).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("returns focus to the message's options button when cancelled", async () => {
    const { user } = setup();
    await clickDelete(user);
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.getByRole("button", { name: "Message options" })).toHaveFocus();
  });

  it("returns focus to the options button on Escape", async () => {
    const { user } = setup();
    await clickDelete(user);
    await user.keyboard("{Escape}");

    expect(screen.getByRole("button", { name: "Message options" })).toHaveFocus();
  });

  it("moves focus to the message list after a delete, not to the page body", async () => {
    const { user } = setup();
    await clickDelete(user);
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect(screen.getByRole("log", { name: "Messages" })).toHaveFocus();
  });
});
