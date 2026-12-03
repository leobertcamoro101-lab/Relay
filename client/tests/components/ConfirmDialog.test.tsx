import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ConfirmDialog from "../../src/components/ConfirmDialog";

function setup(props: Partial<React.ComponentProps<typeof ConfirmDialog>> = {}) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const utils = render(
    <>
      <button>opener</button>
      <ConfirmDialog
        open
        title="Delete this message?"
        message="This can't be undone."
        confirmLabel="Delete"
        onConfirm={onConfirm}
        onCancel={onCancel}
        {...props}
      />
    </>
  );
  return { onConfirm, onCancel, user: userEvent.setup(), ...utils };
}

describe("ConfirmDialog", () => {
  it("renders nothing when closed", () => {
    setup({ open: false });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("is a labelled, described, modal alertdialog", () => {
    setup();
    const dialog = screen.getByRole("alertdialog", { name: "Delete this message?" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription("This can't be undone.");
  });

  it("puts focus on Cancel (the safe choice) when it opens", () => {
    setup();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  });

  it("confirms and cancels with the buttons", async () => {
    const { user, onConfirm, onCancel } = setup();

    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("cancels on Escape", async () => {
    const { user, onCancel, onConfirm } = setup();
    await user.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("cancels when the backdrop is clicked, but not when the dialog itself is", async () => {
    const { user, onCancel } = setup();

    await user.click(screen.getByRole("alertdialog"));
    expect(onCancel).not.toHaveBeenCalled();

    await user.pointer({ keys: "[MouseLeft]", target: screen.getByRole("alertdialog").parentElement! });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("keeps Tab focus inside the dialog", async () => {
    const { user } = setup();
    const cancel = screen.getByRole("button", { name: "Cancel" });
    const confirm = screen.getByRole("button", { name: "Delete" });

    await user.tab();
    expect(confirm).toHaveFocus();
    await user.tab(); // would leave the dialog; wraps instead
    expect(cancel).toHaveFocus();
    await user.tab({ shift: true }); // wraps backwards
    expect(confirm).toHaveFocus();
  });

  it("returns focus to the element that had it before opening", () => {
    const { rerender } = render(
      <>
        <button>opener</button>
        <ConfirmDialog open={false} title="t" onConfirm={vi.fn()} onCancel={vi.fn()} />
      </>
    );
    const opener = screen.getByRole("button", { name: "opener" });
    opener.focus();

    rerender(
      <>
        <button>opener</button>
        <ConfirmDialog open title="t" onConfirm={vi.fn()} onCancel={vi.fn()} />
      </>
    );
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();

    rerender(
      <>
        <button>opener</button>
        <ConfirmDialog open={false} title="t" onConfirm={vi.fn()} onCancel={vi.fn()} />
      </>
    );
    expect(opener).toHaveFocus();
  });

  it("focuses returnFocusRef on close when given, instead of the prior element", async () => {
    const target = document.createElement("button");
    document.body.appendChild(target);
    const ref = { current: target };
    const { rerender, onConfirm, onCancel } = setup({ returnFocusRef: ref });

    rerender(
      <>
        <button>opener</button>
        <ConfirmDialog open={false} title="t" onConfirm={onConfirm} onCancel={onCancel} returnFocusRef={ref} />
      </>
    );

    expect(target).toHaveFocus();
    target.remove();
  });

  it("falls back to the prior element when returnFocusRef is detached", () => {
    const ref = { current: document.createElement("button") }; // never attached
    const { rerender, onConfirm, onCancel } = setup({ returnFocusRef: ref });
    rerender(
      <>
        <button>opener</button>
        <ConfirmDialog open={false} title="t" onConfirm={onConfirm} onCancel={onCancel} returnFocusRef={ref} />
      </>
    );
    expect(ref.current).not.toHaveFocus();
  });
});
