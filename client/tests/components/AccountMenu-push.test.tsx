import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

const unsubscribePush = vi.fn(async () => {});
vi.mock("../../src/utils/push", () => ({ unsubscribePush: (t: unknown) => unsubscribePush(t) }));
import AccountMenu from "../../src/pages/authenticated/AccountMenu";
import { AuthContext } from "../../src/context/auth-context";

describe("AccountMenu logout and push", () => {
  it("drops this device's push subscription (with the still-valid token) before logging out", async () => {
    const order: string[] = [];
    unsubscribePush.mockImplementation(async () => { order.push("unsub"); });
    const logout = vi.fn(() => order.push("logout"));
    render(
      <MemoryRouter>
        <AuthContext.Provider value={{ isLoggedIn: true, userId: "me", name: "Alice", image: null, token: "tok", login: vi.fn(), logout, updateUserInfo: vi.fn() }}>
          <AccountMenu />
        </AuthContext.Provider>
      </MemoryRouter>
    );
    await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
    await userEvent.click(screen.getByRole("button", { name: "Logout" }));
    expect(unsubscribePush).toHaveBeenCalledWith("tok");
    expect(order).toEqual(["unsub", "logout"]);
  });
});
