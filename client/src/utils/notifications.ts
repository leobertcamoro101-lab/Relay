import { isPushActive } from "./push";

// Browser notifications: a small store shared by the account menu (the switch)
// and the chat screen (the sender). Opt-in: nothing is shown, and the browser's
// permission prompt never appears, until the person turns it on in the menu.

const KEY = "relay-notifications"; // "on" | absent/"off"

export type NotifyPermission = NotificationPermission | "unsupported";

export const getPermission = (): NotifyPermission =>
  typeof Notification === "undefined" ? "unsupported" : Notification.permission;

function readPref(): boolean {
  try {
    return localStorage.getItem(KEY) === "on";
  } catch {
    return false; // storage blocked: behave as off
  }
}

let pref = readPref();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

// The permission can change outside the app (browser site settings), so look
// again whenever the person comes back to the tab.
function recheck() {
  emit();
}

export function subscribe(listener: () => void): () => void {
  if (listeners.size === 0 && typeof document !== "undefined") {
    document.addEventListener("visibilitychange", recheck);
    window.addEventListener("focus", recheck);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", recheck);
      window.removeEventListener("focus", recheck);
    }
  };
}

// One string so useSyncExternalStore can compare it by value.
export const getSnapshot = (): string => `${pref ? "on" : "off"}|${getPermission()}`;

export type NotifyStatus = "unsupported" | "blocked" | "off" | "on";

export function getStatus(): NotifyStatus {
  const permission = getPermission();
  if (permission === "unsupported") return "unsupported";
  if (permission === "denied") return "blocked";
  return pref && permission === "granted" ? "on" : "off";
}

export const isEnabled = () => getStatus() === "on";

function setPref(on: boolean) {
  pref = on;
  try {
    if (on) localStorage.setItem(KEY, "on");
    else localStorage.removeItem(KEY);
  } catch {
    // keep it for this session only
  }
  emit();
}

// Turns notifications on, asking the browser for permission the first time.
// Must be called from a click: browsers ignore permission requests otherwise.
export async function enableNotifications(): Promise<NotifyStatus> {
  if (getPermission() === "default") {
    try {
      await Notification.requestPermission();
    } catch {
      // very old browsers use a callback; treat as not granted
    }
  }
  setPref(getPermission() === "granted");
  return getStatus();
}

export function disableNotifications(): void {
  setPref(false);
}

interface ShowOptions {
  body?: string;
  tag?: string; // same tag replaces the earlier one instead of stacking
  onClick?: () => void;
}

// Returns whether a notification was actually shown. Some mobile browsers only
// allow notifications from a service worker and throw here; that is not an
// error for the app, it just means no notification.
export function showNotification(title: string, { body, tag, onClick }: ShowOptions = {}): boolean {
  // With push active the service worker shows it (and skips it when a window is visible).
  if (!isEnabled() || isPushActive()) return false;
  try {
    const n = new Notification(title, { body, tag, icon: "/relay.png" });
    n.onclick = () => {
      window.focus();
      onClick?.();
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}
