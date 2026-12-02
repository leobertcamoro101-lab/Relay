import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MessageInput from "../../src/pages/authenticated/MessageInput";
import { AuthContext, type AuthContextType } from "../../src/context/auth-context";

const sendRequestMock = vi.fn();
vi.mock("../../src/hooks/useHttpClient", () => ({
  useHttpClient: () => ({ sendRequest: sendRequestMock }),
}));

const authValue: AuthContextType = {
  isLoggedIn: true, userId: "me", name: "Alice", image: null, token: "t",
  login: vi.fn(), logout: vi.fn(), updateUserInfo: vi.fn(),
};

beforeEach(() => {
  sendRequestMock.mockReset();
  global.URL.createObjectURL = vi.fn(() => "blob:mock-url");
  global.URL.revokeObjectURL = vi.fn();
});

async function sendFile(response: Record<string, unknown>, file: File) {
  sendRequestMock.mockResolvedValue(response);
  const onSend = vi.fn();
  render(
    <AuthContext.Provider value={authValue}>
      <MessageInput onSend={onSend} onTyping={vi.fn()} />
    </AuthContext.Provider>
  );
  const user = userEvent.setup();
  await user.upload(screen.getByLabelText("Choose a file to attach"), file);
  await user.click(screen.getByRole("button", { name: /send/i }));
  await waitFor(() => expect(onSend).toHaveBeenCalled());
  return onSend;
}

describe("Sending an image keeps the pixel size the server reported", () => {
  it("includes width and height in the attachment", async () => {
    const onSend = await sendFile(
      { url: "https://cdn/x.png", width: 800, height: 600 },
      new File([new Uint8Array(10)], "photo.png", { type: "image/png" })
    );
    expect(onSend).toHaveBeenCalledWith("", {
      url: "https://cdn/x.png", name: "photo.png", type: "image/png", size: 10, width: 800, height: 600,
    });
  });

  it("leaves them out for a document (nothing measured)", async () => {
    const onSend = await sendFile(
      { url: "https://cdn/r.pdf" },
      new File([new Uint8Array(10)], "r.pdf", { type: "application/pdf" })
    );
    expect(onSend).toHaveBeenCalledWith("", { url: "https://cdn/r.pdf", name: "r.pdf", type: "application/pdf", size: 10 });
  });

  it("ignores nonsense sizes from the response", async () => {
    const onSend = await sendFile(
      { url: "https://cdn/x.png", width: 0, height: "tall" },
      new File([new Uint8Array(10)], "photo.png", { type: "image/png" })
    );
    expect(onSend.mock.calls[0][1]).not.toHaveProperty("width");
    expect(onSend.mock.calls[0][1]).not.toHaveProperty("height");
  });
});
