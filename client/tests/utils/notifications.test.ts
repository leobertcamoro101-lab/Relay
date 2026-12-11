import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// The store keeps module-level state, so each test gets a fresh copy.
async function load(permission: NotificationPermission | "none", requestResult: NotificationPermission = "granted") {
  vi.resetModules();
  const instances: any[] = [];
  if (permission === "none") {
    vi.stubGlobal("Notification", undefined);
    delete (globalThis as any).Notification;
  } else {
    const initial = permission as NotificationPermission;
    class FakeNotification {
      static permission: NotificationPermission = initial;
      static requestPermission = vi.fn(async () => {
        FakeNotification.permission = requestResult;
        return requestResult;
      });
      onclick: (() => void) | null = null;
      close = vi.fn();
      constructor(public title: string, public options: any) {
        instances.push(this);
      }
    }
    vi.stubGlobal("Notification", FakeNotification);
  }
  const mod = await import("../../src/utils/notifications");
  return { mod, instances, Fake: (globalThis as any).Notification };
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("notification status", () => {
  it("is unsupported when the browser has no Notification API", async () => {
    const { mod } = await load("none");
    expect(mod.getStatus()).toBe("unsupported");
  });
  it("is off by default, even if the browser already allows it", async () => {
    const { mod } = await load("granted");
    expect(mod.getStatus()).toBe("off");
    expect(mod.isEnabled()).toBe(false);
  });
  it("is blocked when the browser denies it", async () => {
    const { mod } = await load("denied");
    expect(mod.getStatus()).toBe("blocked");
  });
});

describe("enabling and disabling", () => {
  it("asks for permission only when enabling, then turns on and remembers", async () => {
    const { mod, Fake } = await load("default", "granted");
    expect(Fake.requestPermission).not.toHaveBeenCalled();
    expect(await mod.enableNotifications()).toBe("on");
    expect(Fake.requestPermission).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("relay-notifications")).toBe("on");
  });

  it("stays off when permission is refused", async () => {
    const { mod } = await load("default", "denied");
    expect(await mod.enableNotifications()).toBe("blocked");
    expect(localStorage.getItem("relay-notifications")).toBeNull();
  });

  it("does not ask again when already granted", async () => {
    const { mod, Fake } = await load("granted");
    await mod.enableNotifications();
    expect(Fake.requestPermission).not.toHaveBeenCalled();
    expect(mod.getStatus()).toBe("on");
  });

  it("turns off and forgets", async () => {
    const { mod } = await load("granted");
    await mod.enableNotifications();
    mod.disableNotifications();
    expect(mod.getStatus()).toBe("off");
    expect(localStorage.getItem("relay-notifications")).toBeNull();
  });

  it("restores 'on' from storage when the browser still allows it", async () => {
    localStorage.setItem("relay-notifications", "on");
    const { mod } = await load("granted");
    expect(mod.getStatus()).toBe("on");
  });

  it("is off if the saved 'on' was revoked in the browser", async () => {
    localStorage.setItem("relay-notifications", "on");
    const { mod } = await load("denied");
    expect(mod.getStatus()).toBe("blocked");
  });

  it("notifies subscribers and changes the snapshot", async () => {
    const { mod } = await load("granted");
    const listener = vi.fn();
    const off = mod.subscribe(listener);
    const before = mod.getSnapshot();
    await mod.enableNotifications();
    expect(listener).toHaveBeenCalled();
    expect(mod.getSnapshot()).not.toBe(before);
    off();
  });
});

describe("showNotification", () => {
  it("does nothing while off", async () => {
    const { mod, instances } = await load("granted");
    expect(mod.showNotification("Hi")).toBe(false);
    expect(instances).toHaveLength(0);
  });

  it("shows title, body, tag and icon; clicking focuses, runs the callback and closes", async () => {
    const { mod, instances } = await load("granted");
    await mod.enableNotifications();
    const onClick = vi.fn();
    const focus = vi.spyOn(window, "focus").mockImplementation(() => {});
    expect(mod.showNotification("# general", { body: "Zed: hi", tag: "general", onClick })).toBe(true);
    expect(instances[0].title).toBe("# general");
    expect(instances[0].options).toEqual({ body: "Zed: hi", tag: "general", icon: "/relay.png" });
    instances[0].onclick();
    expect(focus).toHaveBeenCalled();
    expect(onClick).toHaveBeenCalled();
    expect(instances[0].close).toHaveBeenCalled();
  });

  it("returns false instead of throwing when the browser refuses the constructor", async () => {
    const { mod } = await load("granted");
    await mod.enableNotifications();
    vi.stubGlobal("Notification", Object.assign(function () { throw new TypeError("Illegal constructor"); }, { permission: "granted" }));
    expect(mod.showNotification("x")).toBe(false);
  });
});
