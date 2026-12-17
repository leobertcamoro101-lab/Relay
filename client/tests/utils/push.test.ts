import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { urlBase64ToUint8Array, subscribePush, unsubscribePush, isPushActive, isPushSupported } from "../../src/utils/push";

const KEY = "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQ";
const keyBytes = urlBase64ToUint8Array(KEY);

let sub: any, reg: any, fetchMock: any;
const json = (body: unknown, ok = true) => ({ ok, json: async () => body });

beforeEach(() => {
  vi.stubEnv("VITE_BACKEND_URL", "https://api.test/api");
  sub = {
    endpoint: "https://fcm.googleapis.com/x",
    options: { applicationServerKey: keyBytes.buffer },
    toJSON: () => ({ endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "a", auth: "b" } }),
    unsubscribe: vi.fn(async () => true),
  };
  reg = { pushManager: { getSubscription: vi.fn(async () => null), subscribe: vi.fn(async () => sub) } };
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { register: vi.fn(async () => reg), ready: Promise.resolve(reg), getRegistration: vi.fn(async () => reg) },
  });
  (window as any).PushManager = class {};
  (globalThis as any).Notification = { permission: "granted" };
  fetchMock = vi.fn(async (url: string) =>
    url.endsWith("/public-key") ? json({ enabled: true, publicKey: KEY }) : json({ ok: true }),
  );
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(async () => {
  await unsubscribePush(null);
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  delete (navigator as any).serviceWorker;
  delete (window as any).PushManager;
  delete (globalThis as any).Notification;
});

describe("urlBase64ToUint8Array", () => {
  it("decodes base64url (no padding) to bytes", () => {
    expect(Array.from(urlBase64ToUint8Array("AQID"))).toEqual([1, 2, 3]);
    expect(Array.from(urlBase64ToUint8Array("-_8"))).toEqual([251, 255]);
  });
  it("decodes the whole key", () => expect(keyBytes.length).toBe(32));
});

describe("subscribePush", () => {
  it("registers the worker, subscribes with the server key, and tells the server", async () => {
    expect(await subscribePush("tok")).toBe(true);
    expect((navigator.serviceWorker.register as any)).toHaveBeenCalledWith("/sw.js");
    const args = reg.pushManager.subscribe.mock.calls[0][0];
    expect(args.userVisibleOnly).toBe(true);
    expect(Array.from(args.applicationServerKey)).toEqual(Array.from(keyBytes));
    const post = fetchMock.mock.calls.find((c: any[]) => c[0].endsWith("/subscribe"));
    expect(post[0]).toBe("https://api.test/api/push/subscribe");
    expect(post[1].headers.Authorization).toBe("Bearer tok");
    expect(JSON.parse(post[1].body).subscription.endpoint).toBe(sub.endpoint);
    expect(isPushActive()).toBe(true);
  });
  it("reuses an existing subscription that matches the server key", async () => {
    reg.pushManager.getSubscription.mockResolvedValue(sub);
    await subscribePush("tok");
    expect(reg.pushManager.subscribe).not.toHaveBeenCalled();
    expect(sub.unsubscribe).not.toHaveBeenCalled();
  });
  it("replaces a subscription made with a different key", async () => {
    const old = { ...sub, options: { applicationServerKey: new Uint8Array([1, 2, 3]).buffer }, unsubscribe: vi.fn(async () => true) };
    reg.pushManager.getSubscription.mockResolvedValue(old);
    await subscribePush("tok");
    expect(old.unsubscribe).toHaveBeenCalled();
    expect(reg.pushManager.subscribe).toHaveBeenCalled();
  });
  it("does nothing when the server has push disabled", async () => {
    fetchMock.mockImplementation(async () => json({ enabled: false, publicKey: null }));
    expect(await subscribePush("tok")).toBe(false);
    expect(navigator.serviceWorker.register).not.toHaveBeenCalled();
    expect(isPushActive()).toBe(false);
  });
  it("does nothing without notification permission", async () => {
    (globalThis as any).Notification = { permission: "default" };
    expect(await subscribePush("tok")).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("is not active if the server rejects the subscription", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith("/public-key") ? json({ enabled: true, publicKey: KEY }) : json({}, false));
    expect(await subscribePush("tok")).toBe(false);
    expect(isPushActive()).toBe(false);
  });
  it("swallows errors (browser refuses, network down)", async () => {
    reg.pushManager.subscribe.mockRejectedValue(new Error("denied"));
    await expect(subscribePush("tok")).resolves.toBe(false);
    fetchMock.mockRejectedValue(new Error("offline"));
    await expect(subscribePush("tok")).resolves.toBe(false);
  });
});

describe("unsubscribePush", () => {
  it("tells the server which device, then drops the browser subscription", async () => {
    reg.pushManager.getSubscription.mockResolvedValue(sub);
    await subscribePush("tok");
    await unsubscribePush("tok");
    const post = fetchMock.mock.calls.find((c: any[]) => c[0].endsWith("/unsubscribe"));
    expect(JSON.parse(post[1].body)).toEqual({ endpoint: sub.endpoint });
    expect(sub.unsubscribe).toHaveBeenCalled();
    expect(isPushActive()).toBe(false);
  });
  it("is a no-op when nothing was subscribed", async () => {
    await unsubscribePush("tok");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("still unsubscribes locally when the server call fails", async () => {
    reg.pushManager.getSubscription.mockResolvedValue(sub);
    fetchMock.mockRejectedValue(new Error("offline"));
    await unsubscribePush("tok");
    expect(sub.unsubscribe).toHaveBeenCalled();
  });
});

describe("isPushSupported", () => {
  it("needs service workers, PushManager and Notification", () => {
    expect(isPushSupported()).toBe(true);
    delete (window as any).PushManager;
    expect(isPushSupported()).toBe(false);
  });
});
