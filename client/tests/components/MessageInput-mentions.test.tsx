import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MessageInput from "../../src/pages/authenticated/MessageInput";

const people = [
  { id: "a1", username: "Alan Elliott" },
  { id: "b2", username: "Bea Alvarez" },
  { id: "c3", username: "Cy Cole" },
];

function setup(candidates: typeof people | undefined | null = people) {
  const onSend = vi.fn();
  render(<MessageInput onSend={onSend} onTyping={vi.fn()} mentionCandidates={candidates ?? undefined} />);
  const input = screen.getByRole("textbox", { name: "Message" });
  return { onSend, input, user: userEvent.setup() };
}

describe("MessageInput @mentions", () => {
  it("opens a list when you type @ and filters as you type", async () => {
    const { user, input } = setup();
    await user.type(input, "hi @");
    expect(screen.getAllByRole("option")).toHaveLength(3);
    await user.type(input, "al");
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Alan Elliott", "Bea Alvarez"]);
  });
  it("Enter picks the highlighted person instead of sending", async () => {
    const { user, input, onSend } = setup();
    await user.type(input, "hi @cy{Enter}");
    expect(onSend).not.toHaveBeenCalled();
    expect(input).toHaveValue("hi @Cy Cole ");
    expect(screen.queryByRole("listbox")).toBeNull();
  });
  it("arrow keys move the highlight", async () => {
    const { user, input } = setup();
    await user.type(input, "@al{ArrowDown}{Enter}");
    expect(input).toHaveValue("@Bea Alvarez ");
  });
  it("clicking an option picks it", async () => {
    const { user, input } = setup();
    await user.type(input, "@");
    await user.click(screen.getByRole("option", { name: "Cy Cole" }));
    expect(input).toHaveValue("@Cy Cole ");
  });
  it("Escape closes the list without picking", async () => {
    const { user, input } = setup();
    await user.type(input, "@al{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(input).toHaveValue("@al");
  });
  it("sends the picked ids with the message", async () => {
    const { user, input, onSend } = setup();
    await user.type(input, "hey @alan{Enter}");
    await user.type(input, "can you look?{Enter}");
    expect(onSend).toHaveBeenCalledWith("hey @Alan Elliott can you look?", undefined, undefined, ["a1"]);
  });
  it("does not send a mention whose name was deleted", async () => {
    const { user, input, onSend } = setup();
    await user.type(input, "@alan{Enter}");
    await user.clear(input);
    await user.type(input, "never mind{Enter}");
    expect(onSend).toHaveBeenCalledWith("never mind", undefined);
  });
  it("is off without candidates (e.g. in a DM)", async () => {
    const { user, input } = setup(null);
    await user.type(input, "hi @al");
    expect(screen.queryByRole("listbox")).toBeNull();
  });
  it("plain Enter still sends when no list is open", async () => {
    const { user, input, onSend } = setup();
    await user.type(input, "hello{Enter}");
    expect(onSend).toHaveBeenCalledWith("hello", undefined);
  });
});

describe("MessageInput @mentions: people found by search", () => {
  const dana = { id: "d4", username: "Dana Offline" };

  function setupSearch(search = vi.fn(async () => [dana]), candidates: typeof people | undefined = people) {
    const onSend = vi.fn();
    render(
      <MessageInput onSend={onSend} onTyping={vi.fn()} mentionCandidates={candidates} searchPeople={search} />,
    );
    return { onSend, search, input: screen.getByRole("textbox", { name: "Message" }), user: userEvent.setup() };
  }

  it("shows someone who is not in the known list once the search answers", async () => {
    const { user, input, search } = setupSearch();
    await user.type(input, "@dan");
    expect(await screen.findByRole("option", { name: "Dana Offline" })).toBeInTheDocument();
    expect(search).toHaveBeenCalledWith("dan", expect.any(AbortSignal));
  });

  it("lists known people first, and each person once", async () => {
    const search = vi.fn(async () => [{ id: "a1", username: "Alan Elliott" }, { id: "x9", username: "Alana Reyes" }]);
    const { user, input } = setupSearch(search);
    await user.type(input, "@ala");
    await screen.findByRole("option", { name: "Alana Reyes" });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Alan Elliott", "Alana Reyes"]);
  });

  it("sends the id of a person found by search", async () => {
    const { user, input, onSend } = setupSearch();
    await user.type(input, "hi @dan");
    await user.click(await screen.findByRole("option", { name: "Dana Offline" }));
    expect(input).toHaveValue("hi @Dana Offline ");
    await user.type(input, "ping{Enter}");
    expect(onSend).toHaveBeenCalledWith("hi @Dana Offline ping", undefined, undefined, ["d4"]);
  });

  it("works when nobody is known yet (empty list)", async () => {
    const { user, input } = setupSearch(undefined, []);
    await user.type(input, "@dan");
    expect(await screen.findByRole("option", { name: "Dana Offline" })).toBeInTheDocument();
  });

  it("hides a found person whose name does not fit what is typed", async () => {
    const search = vi.fn(async () => [{ id: "z9", username: "Zed Match" }]); // e.g. matched by email
    const { user, input } = setupSearch(search);
    await user.type(input, "@dan");
    await waitFor(() => expect(search).toHaveBeenCalled());
    expect(screen.queryByRole("option", { name: "Zed Match" })).toBeNull();
  });

  it("does not search for a bare @", async () => {
    const { user, input, search } = setupSearch();
    await user.type(input, "@");
    expect(screen.getAllByRole("option")).toHaveLength(3);
    expect(search).not.toHaveBeenCalled();
  });

  it("does not search in a DM (no candidates)", async () => {
    const { user, input, search } = setupSearch(undefined, undefined);
    await user.type(input, "@dan");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(search).not.toHaveBeenCalled();
  });

  it("keeps the known people if the search fails", async () => {
    const search = vi.fn(async () => {
      throw new Error("offline");
    });
    const { user, input } = setupSearch(search);
    await user.type(input, "@cy");
    expect(screen.getByRole("option", { name: "Cy Cole" })).toBeInTheDocument();
  });
});
