import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import MessageList from "../../src/pages/authenticated/MessageList";

const me = { id: "me", username: "Alice" };
const messages = [
  { id: "a", userId: "me", username: "Alice", text: "first", timestamp: 100 },
  { id: "b", userId: "u2", username: "Zed", text: "reply", timestamp: 200 },
  { id: "c", userId: "me", username: "Alice", text: "second", timestamp: 300 },
];
const base = { messages, currentUser: me, typingUsers: [], onEditMessage: vi.fn(), onDeleteMessage: vi.fn() };

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn() as any;
});

describe("MessageList read receipts", () => {
  it("shows nothing when receipts are off", () => {
    render(<MessageList {...base} />);
    expect(screen.queryByTestId("seen-by")).toBeNull();
  });
  it("shows nothing when nobody has seen the latest message", () => {
    render(<MessageList {...base} readers={[{ userId: "u2", username: "Zed", at: 250, live: false }]} />);
    expect(screen.queryByTestId("seen-by")).toBeNull();
  });
  it("shows who has seen your latest message, once", () => {
    render(
      <MessageList
        {...base}
        readers={[
          { userId: "u2", username: "Zed", at: 300, live: false },
          { userId: "u3", username: "Bea", at: 0, live: true },
          { userId: "me", username: "Alice", at: 999, live: true },
        ]}
      />,
    );
    const seen = screen.getAllByTestId("seen-by");
    expect(seen).toHaveLength(1);
    expect(seen[0].textContent).toBe("Seen by Zed, Bea");
    expect(document.querySelector("[data-msg-id='c']")!.contains(seen[0])).toBe(true);
  });
  it("is not shown under older messages of yours", () => {
    render(<MessageList {...base} readers={[{ userId: "u2", username: "Zed", at: 999, live: false }]} />);
    expect(document.querySelector("[data-msg-id='a']")!.querySelector("[data-testid='seen-by']")).toBeNull();
  });
  it("ignores a trailing message from someone else", () => {
    render(
      <MessageList
        {...base}
        messages={[...messages, { id: "d", userId: "u2", username: "Zed", text: "later", timestamp: 400 }]}
        readers={[{ userId: "u2", username: "Zed", at: 999, live: false }]}
      />,
    );
    expect(document.querySelector("[data-msg-id='c']")!.querySelector("[data-testid='seen-by']")).not.toBeNull();
  });
});
