import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CreateRoomDialog from "../../src/components/CreateRoomDialog";

function setup(onCreate = vi.fn(async () => null as string | null), open = true) {
  const onCancel = vi.fn();
  render(
    <>
      <button>opener</button>
      <CreateRoomDialog open={open} onCreate={onCreate} onCancel={onCancel} />
    </>
  );
  return { onCreate, onCancel, user: userEvent.setup() };
}

describe("CreateRoomDialog", () => {
  it("renders nothing when closed", () => {
    setup(undefined, false);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("is a labelled modal dialog with the input focused", () => {
    setup();
    expect(screen.getByRole("dialog", { name: "Create a room" })).toHaveAttribute("aria-modal", "true");
    expect(screen.getByLabelText("Room name")).toHaveFocus();
  });

  it("keeps Create disabled until the name is valid, and shows what it will be called", async () => {
    const { user } = setup();
    const create = screen.getByRole("button", { name: "Create" });
    expect(create).toBeDisabled();
    await user.type(screen.getByLabelText("Room name"), "Dev  Talk");
    expect(create).toBeEnabled();
    expect(screen.getByText("# dev-talk")).toBeInTheDocument();
  });

  it("explains a bad name", async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText("Room name"), "bad name!");
    expect(screen.getByRole("alert")).toHaveTextContent(/letters, numbers and hyphens/i);
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
    expect(screen.getByLabelText("Room name")).toBeInvalid();
  });

  it("submits the typed name with the button and with Enter, then closes", async () => {
    const { user, onCreate, onCancel } = setup();
    await user.type(screen.getByLabelText("Room name"), "Gamma{Enter}");
    expect(onCreate).toHaveBeenCalledWith("Gamma");
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
  });

  it("stays open and shows the problem when creating fails, clearing it as you type", async () => {
    const { user, onCancel } = setup(vi.fn(async () => "A room with that name already exists."));
    await user.type(screen.getByLabelText("Room name"), "taken");
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already exists");
    expect(onCancel).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText("Room name"), "2");
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
  });

  it("cancels with Escape, the Cancel button and a backdrop click", async () => {
    const { user, onCancel } = setup();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(2);
    await user.pointer({ keys: "[MouseLeft]", target: screen.getByRole("dialog").parentElement! });
    expect(onCancel).toHaveBeenCalledTimes(3);
  });

  it("keeps Tab inside the dialog", async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText("Room name"), "okay");
    await user.tab(); // Cancel
    await user.tab(); // Create
    await user.tab(); // wraps to the input
    expect(screen.getByLabelText("Room name")).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Create" })).toHaveFocus();
  });
});
