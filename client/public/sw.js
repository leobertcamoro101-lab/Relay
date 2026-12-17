// Relay service worker: shows push notifications when the app isn't open and
// opens the right room when one is tapped. It has no caching or offline logic.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const isRoomId = (v) => typeof v === "string" && v.length > 0 && v.length <= 100 && /^[A-Za-z0-9_-]+$/.test(v);

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title.slice(0, 100) : "Relay";
  const body = typeof data.body === "string" ? data.body.slice(0, 200) : "";
  const room = isRoomId(data.room) ? data.room : null;
  const tag = typeof data.tag === "string" ? data.tag.slice(0, 100) : room || "relay";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      // Someone is looking at Relay: the app already shows unread dots.
      if (windows.some((w) => w.visibilityState === "visible")) return undefined;
      return self.registration.showNotification(title, {
        body,
        tag,
        icon: "/relay.png",
        badge: "/relay.png",
        data: { room },
      });
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const room = event.notification.data && isRoomId(event.notification.data.room) ? event.notification.data.room : null;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const existing = windows[0];
      if (existing) {
        if (room) existing.postMessage({ type: "relay:open-room", room });
        return existing.focus();
      }
      return self.clients.openWindow(room ? `/relay?room=${encodeURIComponent(room)}` : "/relay");
    }),
  );
});
