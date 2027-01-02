import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const { sendRequest, wake, wakeUrls } = vi.hoisted(() => ({
  sendRequest: vi.fn(),
  wake: { status: "ready" as string, ensureReady: vi.fn() },
  wakeUrls: [] as string[],
}));

vi.mock("../../src/hooks/useHttpClient", () => ({
  useHttpClient: () => ({ sendRequest }),
}));
vi.mock("../../src/hooks/useServerWake", () => ({
  useServerWake: (url: string) => {
    wakeUrls.push(url);
    return { status: wake.status, ensureReady: wake.ensureReady };
  },
}));
// Permissive schema: these tests are about waking the server, not about validation rules.
vi.mock("../../src/schemas/login", async () => {
  const { z } = await import("zod");
  return { loginSchema: z.object({}).passthrough() };
});

import Login from "../../src/pages/guest/Login";
import { AuthContext } from "../../src/context/auth-context";
import { WAKE_MESSAGE, WAKE_FAILED_MESSAGE } from "../../src/components/WakeNotice";

const login = vi.fn();

function setup() {
  const view = render(
    <MemoryRouter>
      <AuthContext.Provider value={{ login } as never}>
        <Login />
      </AuthContext.Provider>
    </MemoryRouter>,
  );
  const submit = () => fireEvent.submit(view.container.querySelector("form")!);
  return { ...view, submit };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(() => {
  vi.stubEnv("VITE_BACKEND_URL", "http://api.test/api");
  sendRequest.mockReset();
  sendRequest.mockResolvedValue({ userId: "u1", token: "t", name: "Leo", image: "" });
  login.mockReset();
  wake.status = "ready";
  wake.ensureReady.mockReset();
  wake.ensureReady.mockResolvedValue(true);
  wakeUrls.length = 0;
});

describe("Login: waking the server", () => {
  it("starts waking the backend health endpoint as soon as the page opens", () => {
    setup();
    expect(wakeUrls[0]).toBe("http://api.test/api/health");
  });

  it("shows nothing extra while the server is awake", () => {
    setup();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("explains the wait when the server is waking up", () => {
    wake.status = "waking";
    setup();
    expect(screen.getByRole("status")).toHaveTextContent(WAKE_MESSAGE);
  });

  it("does not send the login request until the server is confirmed awake", async () => {
    const d = deferred<boolean>();
    wake.ensureReady.mockReturnValue(d.promise);
    const { submit } = setup();
    submit();
    await waitFor(() => expect(wake.ensureReady).toHaveBeenCalled());
    expect(sendRequest).not.toHaveBeenCalled();
    d.resolve(true);
    await waitFor(() => expect(sendRequest).toHaveBeenCalledTimes(1));
  });

  it("sends the login request exactly once after waking, and logs the user in", async () => {
    const { submit } = setup();
    submit();
    await waitFor(() => expect(login).toHaveBeenCalled());
    expect(sendRequest).toHaveBeenCalledTimes(1);
    expect(sendRequest.mock.calls[0][0]).toBe("http://api.test/api/users/login");
    expect(sendRequest.mock.calls[0][1]).toBe("POST");
    expect(login.mock.calls[0][0]).toBe("u1");
  });

  it("shows a clear message and sends nothing when the server never wakes up", async () => {
    wake.ensureReady.mockResolvedValue(false);
    const { submit } = setup();
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(WAKE_FAILED_MESSAGE);
    expect(sendRequest).not.toHaveBeenCalled();
    expect(login).not.toHaveBeenCalled();
  });

  it("clears the waking error on the next attempt", async () => {
    wake.ensureReady.mockResolvedValueOnce(false).mockResolvedValue(true);
    const { submit } = setup();
    submit();
    await screen.findByRole("alert");
    submit();
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    await waitFor(() => expect(sendRequest).toHaveBeenCalledTimes(1));
  });

  it("labels the button 'Waking up the server…' while it submits during a cold start", async () => {
    wake.status = "waking";
    wake.ensureReady.mockReturnValue(new Promise(() => {}));
    const { submit } = setup();
    submit();
    expect(await screen.findByRole("button", { name: "Waking up the server…" })).toBeDisabled();
  });

  it("keeps the normal 'Logging in…' label when the server is awake", async () => {
    wake.ensureReady.mockReturnValue(new Promise(() => {}));
    const { submit } = setup();
    submit();
    expect(await screen.findByRole("button", { name: "Logging in…" })).toBeDisabled();
  });

  it("still shows real login errors from the server after it woke up", async () => {
    sendRequest.mockRejectedValue(new Error("Invalid credentials."));
    const { submit } = setup();
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid credentials.");
  });
});
