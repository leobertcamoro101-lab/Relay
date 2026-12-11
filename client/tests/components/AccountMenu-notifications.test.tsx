import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

let status: "unsupported" | "blocked" | "off" | "on" = "off";
const toggle = vi.fn();
vi.mock("../../src/hooks/useNotificationSettings", () => ({
  useNotificationSettings: () => ({ status, toggle }),
}));
import AccountMenu from "../../src/pages/authenticated/AccountMenu";
import { AuthContext } from "../../src/context/auth-context";

const open = async () => {
  render(
    <MemoryRouter>
      <AuthContext.Provider value={{ isLoggedIn: true, userId: "me", name: "Alice", image: null, token: "t", login: vi.fn(), logout: vi.fn(), updateUserInfo: vi.fn() }}>
        <AccountMenu />
      </AuthContext.Provider>
    </MemoryRouter>
  );
  await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
};

beforeEach(() => toggle.mockClear());

describe("AccountMenu notifications switch", () => {
  it.each([["off", "Off"], ["on", "On"], ["blocked", "Blocked"]] as const)("shows %s", async (s, label) => {
    status = s;
    await open();
    expect(screen.getByRole("button", { name: `Notifications: ${label}` })).toBeInTheDocument();
  });

  it("is hidden when the browser has no notifications", async () => {
    status = "unsupported";
    await open();
    expect(screen.queryByText(/Notifications:/)).not.toBeInTheDocument();
  });

  it("toggles on click and keeps the menu open", async () => {
    status = "off";
    await open();
    await userEvent.click(screen.getByRole("button", { name: /Notifications/ }));
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /Theme:/ })).toBeInTheDocument();
  });

  it("explains a blocked state and marks it disabled", async () => {
    status = "blocked";
    await open();
    const btn = screen.getByRole("button", { name: /Notifications: Blocked/ });
    expect(btn).toHaveAttribute("aria-disabled", "true");
    expect(btn).toHaveAttribute("title", expect.stringMatching(/browser settings/i));
  });
});
