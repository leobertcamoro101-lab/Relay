import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render } from "@testing-library/react";
import MessageList from "../../src/pages/authenticated/MessageList";

const me = { id: "me", username: "Alice" };
const messages = [
  { id: "a", userId: "u2", username: "Zed", text: "one", timestamp: 1 },
  { id: "b", userId: "u2", username: "Zed", text: "two", timestamp: 2 },
];
const props = { messages, currentUser: me, typingUsers: [], onEditMessage: vi.fn(), onDeleteMessage: vi.fn() };

// Set on HTMLElement.prototype (not Element's): a test setup that stubs
// scrollIntoView there would otherwise shadow this mock.
let scroll: ReturnType<typeof vi.fn>;
const original = HTMLElement.prototype.scrollIntoView;
beforeEach(() => {
  scroll = vi.fn();
  HTMLElement.prototype.scrollIntoView = scroll as any;
});
afterEach(() => {
  HTMLElement.prototype.scrollIntoView = original;
});

describe("MessageList jumpRequest", () => {
  it("scrolls to the requested message and highlights it", () => {
    const { rerender } = render(<MessageList {...props} />);
    scroll.mockClear();
    rerender(<MessageList {...props} jumpRequest={{ id: "b", nonce: 1 }} />);
    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: "center" }));
    expect(document.getElementById("msg-b")!.className).toContain("bg-relay-accent/15");
  });

  it("does nothing for a message that is not loaded", () => {
    const { rerender } = render(<MessageList {...props} />);
    scroll.mockClear();
    rerender(<MessageList {...props} jumpRequest={{ id: "zzz", nonce: 1 }} />);
    expect(scroll).not.toHaveBeenCalledWith(expect.objectContaining({ block: "center" }));
  });

  it("jumps again when the same message is requested twice", () => {
    const { rerender } = render(<MessageList {...props} />);
    rerender(<MessageList {...props} jumpRequest={{ id: "a", nonce: 1 }} />);
    scroll.mockClear();
    rerender(<MessageList {...props} jumpRequest={{ id: "a", nonce: 2 }} />);
    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: "center" }));
  });
});
