// Runs public/sw.js against a fake service-worker global and checks what it does
// for push and click events.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";

type Handler = (e: any) => void;
let handlers: Record<string, Handler>;
let windows: any[];
let self_: any;

beforeEach(() => {
  handlers = {};
  windows = [];
  self_ = {
    addEventListener: (type: string, fn: Handler) => (handlers[type] = fn),
    skipWaiting: vi.fn(),
    clients: {
      claim: vi.fn(async () => {}),
      matchAll: vi.fn(async () => windows),
      openWindow: vi.fn(async () => ({})),
    },
    registration: { showNotification: vi.fn(async () => {}) },
  };
  vm.runInNewContext(readFileSync(resolve(process.cwd(), "public/sw.js"), "utf8"), { self: self_, encodeURIComponent });
});

const pushEvent = (data: unknown, raw = false) => {
  const waits: Promise<unknown>[] = [];
  const event = {
    data: data === undefined ? null : { json: () => (raw ? JSON.parse(data as string) : data) },
    waitUntil: (p: Promise<unknown>) => waits.push(p),
  };
  handlers.push(event);
  return Promise.all(waits);
};
const clickEvent = (data: unknown) => {
  const waits: Promise<unknown>[] = [];
  const event = { notification: { data, close: vi.fn() }, waitUntil: (p: Promise<unknown>) => waits.push(p) };
  handlers.notificationclick(event);
  return Promise.all(waits).then(() => event);
};

describe("service worker: lifecycle", () => {
  it("activates immediately", async () => {
    handlers.install({});
    expect(self_.skipWaiting).toHaveBeenCalled();
    const waits: Promise<unknown>[] = [];
    handlers.activate({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
    expect(self_.clients.claim).toHaveBeenCalled();
  });
});

describe("service worker: push", () => {
  it("shows the notification with the room for the click", async () => {
    await pushEvent({ title: "# general", body: "Alan: hi", room: "general", tag: "general" });
    expect(self_.registration.showNotification).toHaveBeenCalledWith(
      "# general",
      expect.objectContaining({ body: "Alan: hi", tag: "general", data: { room: "general" }, icon: "/relay.png" }),
    );
  });
  it("stays quiet while a Relay window is visible", async () => {
    windows = [{ visibilityState: "hidden" }, { visibilityState: "visible" }];
    await pushEvent({ title: "t", body: "b", room: "general" });
    expect(self_.registration.showNotification).not.toHaveBeenCalled();
  });
  it("shows it when every window is hidden", async () => {
    windows = [{ visibilityState: "hidden" }];
    await pushEvent({ title: "t", body: "b", room: "general" });
    expect(self_.registration.showNotification).toHaveBeenCalled();
  });
  it("copes with a missing or malformed payload", async () => {
    await pushEvent(undefined);
    await pushEvent("{not json", true);
    expect(self_.registration.showNotification).toHaveBeenCalledTimes(2);
    expect(self_.registration.showNotification.mock.calls[0][0]).toBe("Relay");
  });
  it("drops an invalid room id instead of passing it on", async () => {
    await pushEvent({ title: "t", body: "b", room: "../evil?x=1" });
    expect(self_.registration.showNotification.mock.calls[0][1].data).toEqual({ room: null });
  });
});

describe("service worker: notification click", () => {
  it("closes the notification and opens a new window at the room when none is open", async () => {
    const e = await clickEvent({ room: "dm_a_b" });
    expect(e.notification.close).toHaveBeenCalled();
    expect(self_.clients.openWindow).toHaveBeenCalledWith("/relay?room=dm_a_b");
  });
  it("focuses an open window and tells it which room to show", async () => {
    const w = { postMessage: vi.fn(), focus: vi.fn(async () => w) };
    windows = [w];
    await clickEvent({ room: "tech" });
    expect(w.postMessage).toHaveBeenCalledWith({ type: "relay:open-room", room: "tech" });
    expect(w.focus).toHaveBeenCalled();
    expect(self_.clients.openWindow).not.toHaveBeenCalled();
  });
  it("without a valid room just opens the app", async () => {
    await clickEvent({ room: "bad room!" });
    expect(self_.clients.openWindow).toHaveBeenCalledWith("/relay");
  });
});
