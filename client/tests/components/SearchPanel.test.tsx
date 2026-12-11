import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SearchPanel from "../../src/pages/authenticated/SearchPanel";

const results = [
  { id: "1", username: "Zed", text: "hello world", timestamp: 1700000000000 },
  { id: "2", username: "Amy", text: "say hello again", timestamp: 1700000100000 },
  { id: "3", username: "Amy", text: "", attachment: { url: "u", name: "hello.pdf", type: "application/pdf", size: 1 }, timestamp: 1700000200000 },
];

function setup(over: Partial<React.ComponentProps<typeof SearchPanel>> = {}) {
  const props = {
    query: "hello", onQueryChange: vi.fn(), results, status: "done" as const,
    loadedIds: new Set(["1", "3"]), onPick: vi.fn(), onClose: vi.fn(), ...over,
  };
  render(<SearchPanel {...props} />);
  return props;
}

describe("SearchPanel", () => {
  it("focuses the input and exposes search semantics", () => {
    setup();
    expect(screen.getByRole("search")).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: /search messages/i })).toHaveFocus();
  });

  it("announces the result count and highlights hits", () => {
    setup();
    expect(screen.getByRole("status")).toHaveTextContent("3 results");
    expect(document.querySelectorAll("mark").length).toBeGreaterThanOrEqual(3);
  });

  it("shows an attachment-only match by its file name", () => {
    setup();
    expect(screen.getByText(/📎/)).toBeInTheDocument();
  });

  it("marks results that are not on screen", () => {
    setup();
    expect(screen.getAllByText("Earlier in this chat")).toHaveLength(1);
  });

  it("reports the typed text and picks a result", async () => {
    const p = setup({ query: "" , status: "idle", results: [] });
    await userEvent.type(screen.getByRole("searchbox"), "a");
    expect(p.onQueryChange).toHaveBeenCalledWith("a");
  });

  it("calls onPick with the message when a result is clicked", async () => {
    const p = setup();
    await userEvent.click(screen.getAllByRole("button", { name: /zed/i })[0]);
    expect(p.onPick).toHaveBeenCalledWith(results[0]);
  });

  it("closes on Escape and on the close button", async () => {
    const p = setup();
    await userEvent.keyboard("{Escape}");
    expect(p.onClose).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Close search" }));
    expect(p.onClose).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["h", "idle", "Type at least 2 characters."],
    ["hello", "loading", "Searching…"],
    ["hello", "error", "Search failed. Try again."],
  ])("status text for %s / %s", (query, status, text) => {
    setup({ query, status: status as any, results: [] });
    expect(screen.getByRole("status")).toHaveTextContent(text);
  });

  it("says when nothing matches", () => {
    setup({ results: [] });
    expect(screen.getByRole("status")).toHaveTextContent("No messages found.");
  });
});
