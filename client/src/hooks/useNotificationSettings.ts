import { useCallback, useSyncExternalStore } from "react";
import {
  disableNotifications,
  enableNotifications,
  getSnapshot,
  getStatus,
  subscribe,
  type NotifyStatus,
} from "../utils/notifications";

// The on/off switch for browser notifications, for the account menu.
export function useNotificationSettings(): { status: NotifyStatus; toggle: () => void } {
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const status = getStatus();

  const toggle = useCallback(() => {
    const current = getStatus();
    if (current === "on") disableNotifications();
    else if (current === "off") void enableNotifications();
    // "blocked" can only be undone in the browser's site settings; "unsupported" has no switch
  }, []);

  return { status, toggle };
}
