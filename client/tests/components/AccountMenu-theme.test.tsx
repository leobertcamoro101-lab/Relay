import { describe, it, expect, beforeEach, vi } from "vitest";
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

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

it("lets you cycle the theme from the account menu, and the menu stays open", async () => {
  render(
    <MemoryRouter>
      <AuthContext.Provider value={auth}>
        <AccountMenu />
      </AuthContext.Provider>
    </MemoryRouter>
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Account menu" }));

  await user.click(screen.getByRole("button", { name: /Theme: System/ }));
  expect(screen.getByRole("button", { name: /Theme: Light/ })).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: /Theme: Light/ }));
  expect(screen.getByRole("button", { name: /Theme: Dark/ })).toBeInTheDocument();
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(screen.getByRole("button", { name: "Logout" })).toBeInTheDocument(); // menu still open
});
