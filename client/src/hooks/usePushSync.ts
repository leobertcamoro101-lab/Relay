import { useEffect } from "react";
import { useNotificationSettings } from "./useNotificationSettings";
import { subscribePush, unsubscribePush } from "../utils/push";

// Keeps this device's push subscription in step with the Notifications switch:
// on -> subscribed, off/blocked -> not. Runs at the chat screen so a device that
// was subscribed earlier re-registers each visit (which also refreshes it on
// the server).
export function usePushSync(token: string | null | undefined): void {
  const { status } = useNotificationSettings();
  useEffect(() => {
    if (!token || status === "unsupported") return;
    if (status === "on") void subscribePush(token);
    else void unsubscribePush(token);
  }, [token, status]);
}
