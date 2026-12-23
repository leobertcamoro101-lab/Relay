import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import MessageList from "../../src/pages/authenticated/MessageList";

const me = { id: "me", username: "Alice" };
const base = { currentUser: me, typingUsers: [], onEditMessage: vi.fn(), onDeleteMessage: vi.fn() };
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn() as any;
});

describe("MessageList @mentions", () => {
  it("highlights a mention and keeps the rest of the text", () => {
    const messages = [
      { id: "a", userId: "u2", username: "Zed", text: "hey @Bea Lee, look", timestamp: 1, mentions: [{ userId: "u3", username: "Bea Lee" }] },
    ];
    const { container } = render(<MessageList {...base} messages={messages} />);
    const span = container.querySelector("[data-mention='u3']")!;
    expect(span.textContent).toBe("@Bea Lee");
    expect(container.querySelector("[data-msg-id='a'] p")!.textContent).toBe("hey @Bea Lee, look");
  });
  it("marks a mention of you more strongly", () => {
    const messages = [
      { id: "a", userId: "u2", username: "Zed", text: "@Alice hi", timestamp: 1, mentions: [{ userId: "me", username: "Alice" }] },
      { id: "b", userId: "u2", username: "Zed", text: "@Bea hi", timestamp: 2, mentions: [{ userId: "u3", username: "Bea" }] },
    ];
    const { container } = render(<MessageList {...base} messages={messages} />);
    expect(container.querySelector("[data-mention='me']")!.className).toContain("bg-relay-accent/20");
    expect(container.querySelector("[data-mention='u3']")!.className).not.toContain("bg-relay-accent/20");
  });
  it("shows a plain @ in a message with no mentions", () => {
    const messages = [{ id: "a", userId: "u2", username: "Zed", text: "@Bea hi", timestamp: 1 }];
    const { container } = render(<MessageList {...base} messages={messages} />);
    expect(container.querySelector("[data-mention]")).toBeNull();
  });
});
