import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

vi.mock("../../src/pages/authenticated/AccountMenu", () => ({ default: () => <div /> }));
vi.mock("../../src/pages/authenticated/UserSearch", () => ({ default: () => <div /> }));

const { default: Sidebar } = await import("../../src/pages/authenticated/Sidebar");
import type { ConversationSummary } from "../../src/types";

const conversations: ConversationSummary[] = [
  { roomId: "dm_a_b", otherUser: { id: "b", firstName: "Bea", lastName: "Bob", image: "" } },
];

function setup(currentRoom = "general") {
  const onSwitchRoom = vi.fn();
  render(
    <Sidebar
      currentRoom={currentRoom}
      onlineCount={1}
      users={[]}
      onSwitchRoom={onSwitchRoom}
      currentUser={{ id: "me", username: "Alice" }}
      isOpen
      onClose={vi.fn()}
      conversations={conversations}
      onStartConversation={vi.fn()}
      onDeleteConversation={vi.fn()}
    />
  );
  const row = screen.getByRole("button", { name: "Bea Bob" }).closest("[data-room-id]") as HTMLElement;
  // The wrapper around the "⋮" button is what carries the sr-only class.
  const optionsWrap = () => screen.getByLabelText("Options for Bea Bob").parentElement!.parentElement!;
  return { row, onSwitchRoom, optionsWrap };
}

// Build the pointer events by hand. Some jsdom/Testing Library combinations
// create a bare Event for fireEvent.pointerDown() and silently drop init
// fields like clientY and pointerType, which would make these tests depend on
// the environment instead of the component.
function pointer(el: Element, type: "pointerdown" | "pointermove" | "pointerup", init: Record<string, unknown> = {}) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(e, { pointerType: "touch", clientX: 10, clientY: 10, ...init });
  fireEvent(el, e);
}

function stubTouchDevice(touch: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: touch && q.includes("hover: none"),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Sidebar conversation options on touch devices", () => {
  it("hides the ⋮ visually (but keeps it in the page) until pressed and held", () => {
    stubTouchDevice(true);
    const { row, optionsWrap } = setup();

    expect(optionsWrap()).toHaveClass("sr-only"); // still in the accessibility tree
    pointer(row, "pointerdown", { pointerType: "touch", clientX: 10, clientY: 10 });
    act(() => { vi.advanceTimersByTime(499); });
    expect(optionsWrap()).toHaveClass("sr-only"); // not yet
    act(() => { vi.advanceTimersByTime(2); });
    expect(optionsWrap()).not.toHaveClass("sr-only");
  });

  it("does not open the conversation for the click that ends a long press, but does for a normal tap", () => {
    stubTouchDevice(true);
    const { row, onSwitchRoom } = setup();

    pointer(row, "pointerdown", { pointerType: "touch", clientX: 10, clientY: 10 });
    act(() => { vi.advanceTimersByTime(600); });
    pointer(row, "pointerup", { pointerType: "touch" });
    fireEvent.click(row);
    expect(onSwitchRoom).not.toHaveBeenCalled();

    pointer(row, "pointerdown", { pointerType: "touch", clientX: 10, clientY: 10 });
    pointer(row, "pointerup", { pointerType: "touch" });
    fireEvent.click(row);
    expect(onSwitchRoom).toHaveBeenCalledWith("dm_a_b");
  });

  it("a finger that drifts (scrolling) or lifts early does not count as a long press", () => {
    stubTouchDevice(true);
    const { row, optionsWrap } = setup();

    pointer(row, "pointerdown", { pointerType: "touch", clientX: 10, clientY: 10 });
    pointer(row, "pointermove", { pointerType: "touch", clientX: 10, clientY: 60 });
    act(() => { vi.advanceTimersByTime(700); });
    expect(optionsWrap()).toHaveClass("sr-only");

    pointer(row, "pointerdown", { pointerType: "touch", clientX: 10, clientY: 10 });
    pointer(row, "pointerup", { pointerType: "touch" });
    act(() => { vi.advanceTimersByTime(700); });
    expect(optionsWrap()).toHaveClass("sr-only");
  });

  it("touching elsewhere hides it again", () => {
    stubTouchDevice(true);
    const { row, optionsWrap } = setup();
    pointer(row, "pointerdown", { pointerType: "touch", clientX: 10, clientY: 10 });
    act(() => { vi.advanceTimersByTime(600); });
    expect(optionsWrap()).not.toHaveClass("sr-only");

    pointer(document.body, "pointerdown", { pointerType: "touch" });
    expect(optionsWrap()).toHaveClass("sr-only");
  });

  it("always shows the ⋮ for the open conversation on touch", () => {
    stubTouchDevice(true);
    const { optionsWrap } = setup("dm_a_b");
    expect(optionsWrap()).not.toHaveClass("sr-only");
  });

  it("still works if the environment doesn't report pointerType (falls back to the no-hover check)", () => {
    stubTouchDevice(true);
    const { row, onSwitchRoom, optionsWrap } = setup();

    // A bare event carries no pointerType at all.
    fireEvent(row, new Event("pointerdown", { bubbles: true }));
    act(() => { vi.advanceTimersByTime(600); });
    expect(optionsWrap()).not.toHaveClass("sr-only");

    fireEvent.click(row);
    expect(onSwitchRoom).not.toHaveBeenCalled();
  });

  it("ignores mouse presses: no long-press behavior on desktop", () => {
    stubTouchDevice(false);
    const { row, optionsWrap } = setup();
    pointer(row, "pointerdown", { pointerType: "mouse", clientX: 10, clientY: 10 });
    act(() => { vi.advanceTimersByTime(700); });
    // hidden until hover/focus (CSS), never revealed by a timer
    expect(optionsWrap()).toHaveClass("sr-only");
  });
});
