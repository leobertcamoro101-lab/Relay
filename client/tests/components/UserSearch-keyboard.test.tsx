import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import UserSearch from "../../src/pages/authenticated/UserSearch";
import { AuthContext, type AuthContextType } from "../../src/context/auth-context";

const sendRequestMock = vi.fn();
vi.mock("../../src/hooks/useHttpClient", () => ({
  useHttpClient: () => ({ sendRequest: sendRequestMock }),
}));

const authValue: AuthContextType = {
  isLoggedIn: true,
  userId: "me",
  name: "Alice",
  image: null,
  token: "test-token",
  login: vi.fn(),
  logout: vi.fn(),
  updateUserInfo: vi.fn(),
};

const bea = { id: "u1", firstName: "Bea", lastName: "Bob", image: "" };
const cy = { id: "u2", firstName: "Cy", lastName: "Cole", image: "" };

function renderSearch(onSelectUser = vi.fn()) {
  render(
    <AuthContext.Provider value={authValue}>
      <UserSearch onSelectUser={onSelectUser} />
    </AuthContext.Provider>
  );
  return { onSelectUser, user: userEvent.setup() };
}

beforeEach(() => sendRequestMock.mockReset());

describe("Search debounce", () => {
  it("sends one request for a burst of keystrokes, with the final query", async () => {
    sendRequestMock.mockResolvedValue({ users: [bea] });
    const { user } = renderSearch();

    await user.type(screen.getByRole("combobox", { name: "Find people" }), "bea");

    expect(await screen.findByText("Bea Bob")).toBeInTheDocument();
    expect(sendRequestMock).toHaveBeenCalledTimes(1);
    expect(sendRequestMock.mock.calls[0][0]).toContain("/users?q=bea");
  });

  it("does not fire a pending request after the box is cleared", async () => {
    const { user } = renderSearch();
    const input = screen.getByRole("combobox", { name: "Find people" });

    await user.type(input, "be");
    await user.clear(input);
    await new Promise((r) => setTimeout(r, 400)); // longer than the debounce

    expect(sendRequestMock).not.toHaveBeenCalled();
  });

  it("ignores a slow response for an older query", async () => {
    let resolveOld: (v: unknown) => void = () => {};
    sendRequestMock
      .mockImplementationOnce(() => new Promise((res) => (resolveOld = res))) // "be" — slow
      .mockResolvedValueOnce({ users: [cy] }); // "bec" — fast
    const { user } = renderSearch();
    const input = screen.getByRole("combobox", { name: "Find people" });

    await user.type(input, "be");
    await waitFor(() => expect(sendRequestMock).toHaveBeenCalledTimes(1));
    await user.type(input, "c");
    expect(await screen.findByText("Cy Cole")).toBeInTheDocument();

    resolveOld({ users: [bea] }); // the stale answer arrives late
    await new Promise((r) => setTimeout(r, 20));

    expect(screen.getByText("Cy Cole")).toBeInTheDocument();
    expect(screen.queryByText("Bea Bob")).not.toBeInTheDocument();
  });
});

describe("Combobox keyboard support", () => {
  it("exposes combobox/listbox semantics", async () => {
    sendRequestMock.mockResolvedValue({ users: [bea, cy] });
    const { user } = renderSearch();
    const input = screen.getByRole("combobox", { name: "Find people" });
    expect(input).toHaveAttribute("aria-expanded", "false");

    await user.type(input, "b");

    expect(await screen.findByRole("listbox", { name: "People" })).toBeInTheDocument();
    expect(input).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("option")).toHaveLength(2);
  });

  it("moves the active option with the arrow keys while focus stays in the input", async () => {
    sendRequestMock.mockResolvedValue({ users: [bea, cy] });
    const { user } = renderSearch();
    const input = screen.getByRole("combobox", { name: "Find people" });
    await user.type(input, "b");
    const [first, second] = await screen.findAllByRole("option");

    await user.keyboard("{ArrowDown}");
    expect(first).toHaveAttribute("aria-selected", "true");
    expect(input).toHaveAttribute("aria-activedescendant", first.id);

    await user.keyboard("{ArrowDown}");
    expect(second).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{ArrowDown}"); // wraps
    expect(first).toHaveAttribute("aria-selected", "true");

    await user.keyboard("{ArrowUp}"); // wraps backwards
    expect(second).toHaveAttribute("aria-selected", "true");
    expect(input).toHaveFocus();
  });

  it("selects the active option with Enter and clears the box", async () => {
    sendRequestMock.mockResolvedValue({ users: [bea, cy] });
    const { user, onSelectUser } = renderSearch();
    const input = screen.getByRole("combobox", { name: "Find people" });
    await user.type(input, "b");
    await screen.findAllByRole("option");

    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");

    expect(onSelectUser).toHaveBeenCalledWith("u2");
    expect(input).toHaveValue("");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("Enter with no active option does nothing", async () => {
    sendRequestMock.mockResolvedValue({ users: [bea] });
    const { user, onSelectUser } = renderSearch();
    await user.type(screen.getByRole("combobox", { name: "Find people" }), "b");
    await screen.findAllByRole("option");

    await user.keyboard("{Enter}");

    expect(onSelectUser).not.toHaveBeenCalled();
  });

  it("closes the list on Escape and keeps the query", async () => {
    sendRequestMock.mockResolvedValue({ users: [bea] });
    const { user } = renderSearch();
    const input = screen.getByRole("combobox", { name: "Find people" });
    await user.type(input, "b");
    await screen.findByRole("listbox");

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(input).toHaveValue("b");
    expect(input).toHaveAttribute("aria-expanded", "false");
  });

  it("clicking an option selects it", async () => {
    sendRequestMock.mockResolvedValue({ users: [bea] });
    const { user, onSelectUser } = renderSearch();
    await user.type(screen.getByRole("combobox", { name: "Find people" }), "b");

    await user.click(await screen.findByRole("option", { name: /Bea Bob/ }));

    expect(onSelectUser).toHaveBeenCalledWith("u1");
  });
});
