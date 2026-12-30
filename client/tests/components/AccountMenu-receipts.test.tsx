import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import AccountMenu from "../../src/pages/authenticated/AccountMenu";
import { AuthContext, type AuthContextType } from "../../src/context/auth-context";

const auth: AuthContextType = {
  isLoggedIn: true,
  userId: "me",
  name: "Alice",
  image: null,
  token: "t",
  login: vi.fn(),
  logout: vi.fn(),
  updateUserInfo: vi.fn(),
};

const ok = (body: unknown = {}) => ({ ok: true, json: async () => body }) as Response;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv("VITE_BACKEND_URL", "http://api.test");
  fetchMock = vi.fn(async () => ok({ sendReceipts: true }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const open = async () => {
  render(
    <MemoryRouter>
      <AuthContext.Provider value={auth}>
        <AccountMenu />
      </AuthContext.Provider>
    </MemoryRouter>,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Account menu" }));
  return user;
};

describe("AccountMenu: read receipts switch", () => {
  it("shows the saved setting when the menu opens", async () => {
    fetchMock.mockResolvedValue(ok({ sendReceipts: false }));
    await open();
    expect(await screen.findByRole("button", { name: /Read receipts: Off/ })).toBeInTheDocument();
  });

  it("does not ask the server until the menu is opened", () => {
    render(
      <MemoryRouter>
        <AuthContext.Provider value={auth}>
          <AccountMenu />
        </AuthContext.Provider>
      </MemoryRouter>,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("flips the switch, saves it, and the menu stays open", async () => {
    const user = await open();
    await user.click(await screen.findByRole("button", { name: /Read receipts: On/ }));
    expect(await screen.findByRole("button", { name: /Read receipts: Off/ })).toBeInTheDocument();
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
    expect(JSON.parse(patch![1].body)).toEqual({ sendReceipts: false });
    expect(screen.getByRole("button", { name: "Logout" })).toBeInTheDocument();
  });

  it("shows … and does nothing until the setting has loaded", async () => {
    fetchMock.mockReturnValue(new Promise(() => {})); // never answers
    const user = await open();
    const btn = screen.getByRole("button", { name: /Read receipts: …/ });
    expect(btn).toHaveAttribute("aria-disabled", "true");
    await user.click(btn);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(false);
  });
});
