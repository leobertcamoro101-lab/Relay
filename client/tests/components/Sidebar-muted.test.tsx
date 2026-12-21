import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import Sidebar from "../../src/pages/authenticated/Sidebar";

vi.mock("../../src/pages/authenticated/AccountMenu", () => ({ default: () => <div /> }));
vi.mock("../../src/pages/authenticated/UserSearch", () => ({ default: () => <div /> }));

const conversations = [
  { roomId: "dm_a_b", otherUser: { id: "b", firstName: "Bea", lastName: "Bob", image: "" } },
  { roomId: "dm_a_c", otherUser: { id: "c", firstName: "Cy", lastName: "Cole", image: "" } },
];
const renderSidebar = (muted?: ReadonlySet<string>) =>
  render(
    <Sidebar
      currentRoom="general" onlineCount={2} users={[{ id: "a", username: "Me" }]}
      onSwitchRoom={vi.fn()} currentUser={{ id: "a", username: "Me" }} isOpen={false} onClose={vi.fn()}
      conversations={conversations} onStartConversation={vi.fn()} onDeleteConversation={vi.fn()}
      muted={muted}
    />
  );

describe("Sidebar muted icon", () => {
  it("shows none when nothing is muted", () => {
    renderSidebar();
    expect(screen.queryByRole("img", { name: "Muted" })).toBeNull();
  });
  it("marks a muted room only", () => {
    renderSidebar(new Set(["tech"]));
    const row = screen.getByRole("button", { name: /# tech/ });
    expect(within(row).getByRole("img", { name: "Muted" })).toBeTruthy();
    expect(within(screen.getByRole("button", { name: /# general/ })).queryByRole("img", { name: "Muted" })).toBeNull();
  });
  it("marks a muted DM", () => {
    renderSidebar(new Set(["dm_a_b"]));
    expect(screen.getAllByRole("img", { name: "Muted" })).toHaveLength(1);
  });
});
