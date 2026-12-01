import { useCallback, useEffect, useRef } from "react";
import type { KeyboardEvent } from "react";

/**
 * Keyboard behaviour for a `role="menu"` popup (WAI-ARIA menu button pattern):
 *  - opening the menu moves focus to its first item
 *  - ArrowDown/ArrowRight and ArrowUp/ArrowLeft move between items (wrapping)
 *  - Home / End jump to the first / last item
 *  - Escape closes the menu and returns focus to the button that opened it
 *  - Tab closes the menu and lets focus move on naturally
 *
 * Usage: put `ref={triggerRef}` on the button that opens the menu, and
 * `ref={menuRef}` + `onKeyDown={onKeyDown}` on the `role="menu"` element.
 * Items must have `role="menuitem"`. When several menus share one hook
 * instance's refs (one per row), only attach the refs to the open one.
 */
export function useMenuKeyboard<M extends HTMLElement = HTMLDivElement>(
  open: boolean,
  onClose: () => void
) {
  const menuRef = useRef<M>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const getItems = () =>
    Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []
    );

  useEffect(() => {
    if (open) getItems()[0]?.focus();
  }, [open]);

  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLElement>) => {
      const items = getItems();
      const index = items.indexOf(document.activeElement as HTMLElement);

      switch (e.key) {
        case "ArrowDown":
        case "ArrowRight":
          e.preventDefault();
          items[(index + 1) % items.length]?.focus();
          break;
        case "ArrowUp":
        case "ArrowLeft":
          e.preventDefault();
          items[(index - 1 + items.length) % items.length]?.focus();
          break;
        case "Home":
          e.preventDefault();
          items[0]?.focus();
          break;
        case "End":
          e.preventDefault();
          items[items.length - 1]?.focus();
          break;
        case "Escape":
          e.preventDefault();
          e.stopPropagation(); // don't also cancel a reply/edit listening for Escape higher up
          onClose();
          triggerRef.current?.focus();
          break;
        case "Tab":
          onClose();
          break;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onClose]
  );

  return { menuRef, triggerRef, onKeyDown };
}
