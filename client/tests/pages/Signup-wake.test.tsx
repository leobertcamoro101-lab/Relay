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
vi.mock("../../src/schemas/signup", async () => {
  const { z } = await import("zod");
  return { personalInfoSchema: z.object({}).passthrough() };
});

import Signup from "../../src/pages/guest/Signup";
import { AuthContext } from "../../src/context/auth-context";
import { WAKE_MESSAGE, WAKE_FAILED_MESSAGE } from "../../src/components/WakeNotice";

const login = vi.fn();

function setup() {
  const view = render(
    <MemoryRouter>
      <AuthContext.Provider value={{ login } as never}>
        <Signup />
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

describe("Signup: waking the server", () => {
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

  it("does not send the signup request until the server is confirmed awake", async () => {
    const d = deferred<boolean>();
    wake.ensureReady.mockReturnValue(d.promise);
    const { submit } = setup();
    submit();
    await waitFor(() => expect(wake.ensureReady).toHaveBeenCalled());
    expect(sendRequest).not.toHaveBeenCalled();
    d.resolve(true);
    await waitFor(() => expect(sendRequest).toHaveBeenCalledTimes(1));
  });

  it("sends the signup request exactly once (never re-sent, so no duplicate accounts)", async () => {
    const { submit } = setup();
    submit();
    await waitFor(() => expect(login).toHaveBeenCalled());
    expect(sendRequest).toHaveBeenCalledTimes(1);
    expect(sendRequest.mock.calls[0][0]).toBe("http://api.test/api/users/signup");
    expect(sendRequest.mock.calls[0][1]).toBe("POST");
  });

  it("shows a clear message and sends nothing when the server never wakes up", async () => {
    wake.ensureReady.mockResolvedValue(false);
    const { submit } = setup();
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(WAKE_FAILED_MESSAGE);
    expect(sendRequest).not.toHaveBeenCalled();
    expect(login).not.toHaveBeenCalled();
  });

  it("labels the button 'Waking up the server…' while it submits during a cold start", async () => {
    wake.status = "waking";
    wake.ensureReady.mockReturnValue(new Promise(() => {}));
    const { submit } = setup();
    submit();
    expect(await screen.findByRole("button", { name: "Waking up the server…" })).toBeDisabled();
  });

  it("keeps the normal 'Creating account…' label when the server is awake", async () => {
    wake.ensureReady.mockReturnValue(new Promise(() => {}));
    const { submit } = setup();
    submit();
    expect(await screen.findByRole("button", { name: "Creating account…" })).toBeDisabled();
  });

  it("still shows real signup errors from the server after it woke up", async () => {
    sendRequest.mockRejectedValue(new Error("Email already in use."));
    const { submit } = setup();
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("Email already in use.");
  });
});
