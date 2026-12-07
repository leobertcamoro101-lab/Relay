/**
 * The sidebar is a drawer below md. Closed: inert (not tabbable). Open: a modal
 * dialog that closes on Escape and hands focus back to whatever opened it.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import type { ComponentProps } from "react";

vi.mock("../../src/pages/authenticated/AccountMenu", () => ({ default: () => <div /> }));
vi.mock("../../src/pages/authenticated/UserSearch", () => ({ default: () => <div /> }));

const { default: Sidebar } = await import("../../src/pages/authenticated/Sidebar");

function stubViewport(desktop: boolean) {
  window.matchMedia = ((q: string) => ({
    matches: desktop && q.includes("min-width"),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

function ui(over: Partial<ComponentProps<typeof Sidebar>> = {}) {
  return (
    <>
      <button>opener</button>
      <Sidebar
        currentRoom="general"
        onlineCount={1}
        users={[]}
        onSwitchRoom={vi.fn()}
        currentUser={{ id: "me", username: "Alice" }}
        isOpen={false}
        onClose={vi.fn()}
        conversations={[]}
        onStartConversation={vi.fn()}
        onDeleteConversation={vi.fn()}
        {...over}
      />
    </>
  );
}

afterEach(() => {
  // @ts-expect-error restore jsdom default (no matchMedia)
  delete window.matchMedia;
});

describe("mobile drawer", () => {
  it("is inert while closed", () => {
    stubViewport(false);
    const { container } = render(ui());
    // jsdom doesn't implement inert's effect on the accessibility tree, so check the attribute itself.
    const drawer = container.querySelector("[inert]");
    expect(drawer).not.toBeNull();
    expect(drawer).toContainElement(screen.getByText("Rooms"));
  });

  it("is a modal dialog, with focus inside, while open", () => {
    stubViewport(false);
    render(ui({ isOpen: true }));
    const dialog = screen.getByRole("dialog", { name: "Menu" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).not.toHaveAttribute("inert");
    expect(screen.getByRole("button", { name: "Close menu" })).toHaveFocus();
  });

  it("closes on Escape", () => {
    stubViewport(false);
    const onClose = vi.fn();
    render(ui({ isOpen: true, onClose }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("returns focus to the opener when it closes", () => {
    stubViewport(false);
    const { rerender } = render(ui());
    screen.getByText("opener").focus();
    rerender(ui({ isOpen: true }));
    expect(screen.getByRole("button", { name: "Close menu" })).toHaveFocus();
    rerender(ui({ isOpen: false }));
    expect(screen.getByText("opener")).toHaveFocus();
  });
});

describe("desktop sidebar", () => {
  it("is a plain column: never inert, not a dialog, Escape does nothing", () => {
    stubViewport(true);
    const onClose = vi.fn();
    const { container } = render(ui({ isOpen: false, onClose }));
    expect(container.querySelector("[inert]")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });
});
