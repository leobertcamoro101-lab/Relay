// Web Push on the client: registers the service worker, subscribes this device
// with the server's VAPID key, and tells the server about it. Everything here
// is best-effort: if push isn't available the app still works with in-page
// notifications only.

const API = () => `${import.meta.env.VITE_BACKEND_URL}/push`;

let active = false;
// True once this device is subscribed. In-page notifications stand down then,
// so one message doesn't notify twice (page + service worker).
export const isPushActive = () => active;

export const isPushSupported = (): boolean =>
  typeof navigator !== "undefined" &&
  "serviceWorker" in navigator &&
  typeof window !== "undefined" &&
  "PushManager" in window &&
  typeof Notification !== "undefined";

export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array): boolean => {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
};

const post = (path: string, token: string, body: unknown) =>
  fetch(`${API()}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

// Returns true when this device is subscribed and the server knows about it.
export async function subscribePush(token: string): Promise<boolean> {
  if (!isPushSupported() || Notification.permission !== "granted") return false;
  try {
    const keyRes = await fetch(`${API()}/public-key`, { headers: { Authorization: `Bearer ${token}` } });
    if (!keyRes.ok) return false;
    const { enabled, publicKey } = (await keyRes.json()) as { enabled: boolean; publicKey: string | null };
    if (!enabled || !publicKey) return false;

    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const key = urlBase64ToUint8Array(publicKey);

    let sub = await reg.pushManager.getSubscription();
    // The server's key changed (new VAPID pair): the old subscription is useless.
    if (sub && !sameKey(sub.options.applicationServerKey, key)) {
      await sub.unsubscribe();
      sub = null;
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });

    const res = await post("subscribe", token, { subscription: sub.toJSON() });
    active = res.ok;
    return active;
  } catch {
    active = false;
    return false;
  }
}

// Forgets this device on the server and in the browser. Safe to call when
// nothing was ever subscribed.
export async function unsubscribePush(token: string | null): Promise<void> {
  active = false;
  if (!isPushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    if (token) await post("unsubscribe", token, { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  } catch {
    // nothing useful to do; the server drops dead subscriptions on its own
  }
}
