import { describe, it, expect, vi, afterEach } from "vitest";
import {
  isAllowedPushEndpoint, parseSubscription, buildPushPayload, pushRecipientIds,
  sendPushToUsers, pushForMessage, MAX_SUBSCRIPTIONS_PER_USER, type PushDeps,
} from "../src/util/push.js";
import PushSubscription from "../src/models/push-subscription.js";
import { publicKey, subscribe, unsubscribe } from "../src/controllers/push-controller.js";

const statusOf = (err: any) => err?.code ?? err?.statusCode ?? err?.status;
const FCM = "https://fcm.googleapis.com/fcm/send/abc123";
const KEYS = { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQ", auth: "tBHItJI5svbpez7KI4CCXg" };
const ENV = { ...process.env };

afterEach(() => {
  vi.restoreAllMocks();
  process.env = { ...ENV };
});

describe("isAllowedPushEndpoint", () => {
  it.each([
    FCM,
    "https://updates.push.services.mozilla.com/wpush/v2/xyz",
    "https://web.push.apple.com/QAbc",
    "https://wns2-par02p.notify.windows.com/w/?token=x",
    "https://fcm.googleapis.com:443/fcm/send/x",
  ])("accepts %s", (u) => expect(isAllowedPushEndpoint(u)).toBe(true));

  it.each([
    "http://fcm.googleapis.com/fcm/send/x",
    "https://evil.example.com/fcm.googleapis.com",
    "https://fcm.googleapis.com.evil.com/x",
    "https://user:pw@fcm.googleapis.com/x",
    "https://fcm.googleapis.com:8443/x",
    "https://localhost/x",
    "https://127.0.0.1/x",
    "not a url",
    "",
    FCM + "/" + "a".repeat(2100),
  ])("rejects %s", (u) => expect(isAllowedPushEndpoint(u)).toBe(false));

  it("rejects non-strings", () => {
    for (const v of [undefined, null, 5, {}, ["x"]]) expect(isAllowedPushEndpoint(v)).toBe(false);
  });
});

describe("parseSubscription", () => {
  it("accepts a valid subscription", () => {
    expect(parseSubscription({ endpoint: FCM, keys: KEYS })).toEqual({ endpoint: FCM, ...KEYS });
  });
  it.each([
    [null], [undefined], ["x"],
    [{ endpoint: "https://evil.com/x", keys: KEYS }],
    [{ endpoint: FCM }],
    [{ endpoint: FCM, keys: { p256dh: KEYS.p256dh } }],
    [{ endpoint: FCM, keys: { p256dh: "bad key!", auth: KEYS.auth } }],
    [{ endpoint: FCM, keys: { p256dh: "a".repeat(201), auth: KEYS.auth } }],
    [{ endpoint: FCM, keys: { p256dh: 5, auth: KEYS.auth } }],
  ])("rejects %j", (raw) => expect(parseSubscription(raw)).toHaveProperty("error"));
});

describe("buildPushPayload", () => {
  it("DM: sender name as title, bare text as body", () => {
    const p = buildPushPayload({ room: "dm_a1_b2", senderName: "Alan", text: "hi there" });
    expect(p).toEqual({ title: "Alan", body: "hi there", room: "dm_a1_b2", tag: "dm_a1_b2" });
  });
  it("room: '# room' title and 'sender: text' body", () => {
    const p = buildPushPayload({ room: "general", senderName: "Leobert", text: "hello" });
    expect(p.title).toBe("# general");
    expect(p.body).toBe("Leobert: hello");
    expect(p.tag).toBe("general");
  });
  it("attachment-only messages show the file name", () => {
    expect(buildPushPayload({ room: "general", senderName: "L", text: "  ", attachmentName: "cat.png" }).body).toBe("L: 📎 cat.png");
  });
  it("falls back to a generic body", () => {
    expect(buildPushPayload({ room: "dm_a1_b2", senderName: "A" }).body).toBe("New message");
  });
  it("clips long bodies to 100 characters", () => {
    const p = buildPushPayload({ room: "general", senderName: "L", text: "x".repeat(500) });
    expect(p.body.length).toBe(100);
    expect(p.body.endsWith("…")).toBe(true);
  });
});

describe("pushRecipientIds", () => {
  const base = { room: "general", senderUserId: "s", canJoin: () => true, isViewing: () => false };
  it("skips the sender, non-members, viewers, and dedupes", () => {
    const out = pushRecipientIds({
      ...base,
      candidates: ["s", "a", "a", "b", "c"],
      canJoin: (_r, id) => id !== "b",
      isViewing: (id) => id === "c",
    });
    expect(out).toEqual(["a"]);
  });
});

const makeDeps = (over: Partial<PushDeps> = {}): PushDeps => ({
  findSubscriptions: vi.fn(async (ids: string[]) => ids.map((id) => ({ endpoint: `${FCM}/${id}`, ...KEYS }))),
  subscribedUserIds: vi.fn(async () => ["a", "b", "s"]),
  mutedUserIds: vi.fn(async () => [] as string[]),
  send: vi.fn(async () => ({})),
  remove: vi.fn(async () => ({})),
  ...over,
});
const payload = { title: "t", body: "b", room: "general", tag: "general" };

describe("sendPushToUsers", () => {
  it("sends JSON to every device", async () => {
    const deps = makeDeps();
    await sendPushToUsers(["a", "b"], payload, deps);
    expect(deps.send).toHaveBeenCalledTimes(2);
    expect(JSON.parse((deps.send as any).mock.calls[0][1])).toEqual(payload);
  });
  it("does nothing for no recipients", async () => {
    const deps = makeDeps();
    await sendPushToUsers([], payload, deps);
    expect(deps.findSubscriptions).not.toHaveBeenCalled();
  });
  it.each([404, 410])("removes the subscription on %i", async (statusCode) => {
    const deps = makeDeps({ send: vi.fn(async () => { throw { statusCode }; }) });
    await sendPushToUsers(["a"], payload, deps);
    expect(deps.remove).toHaveBeenCalledWith(`${FCM}/a`);
  });
  it("keeps the subscription on other errors and never throws", async () => {
    const deps = makeDeps({ send: vi.fn(async () => { throw { statusCode: 500 }; }) });
    await expect(sendPushToUsers(["a"], payload, deps)).resolves.toBeUndefined();
    expect(deps.remove).not.toHaveBeenCalled();
  });
  it("never throws when the lookup fails", async () => {
    const deps = makeDeps({ findSubscriptions: vi.fn(async () => { throw new Error("db"); }) });
    await expect(sendPushToUsers(["a"], payload, deps)).resolves.toBeUndefined();
  });
  it("one failing device doesn't block the others", async () => {
    let n = 0;
    const deps = makeDeps({ send: vi.fn(async () => { if (n++ === 0) throw { statusCode: 500 }; }) });
    await sendPushToUsers(["a", "b"], payload, deps);
    expect(deps.send).toHaveBeenCalledTimes(2);
  });
});

describe("pushForMessage", () => {
  const msg = { senderUserId: "s", senderName: "Sender", text: "yo", canJoin: () => true, isViewing: () => false };

  it("DM goes only to the other participant", async () => {
    const deps = makeDeps();
    await pushForMessage({ ...msg, room: "dm_s_r", canJoin: () => true }, deps);
    expect(deps.subscribedUserIds).not.toHaveBeenCalled();
    expect(deps.findSubscriptions).toHaveBeenCalledWith(["r"]);
  });
  it("room messages go to subscribed users except sender and viewers", async () => {
    const deps = makeDeps();
    await pushForMessage({ ...msg, room: "general", isViewing: (id) => id === "b" }, deps);
    expect(deps.findSubscriptions).toHaveBeenCalledWith(["a"]);
  });
  it("respects canJoin for private custom rooms", async () => {
    const deps = makeDeps();
    await pushForMessage({ ...msg, room: "secret", canJoin: (_r, id) => id === "b" }, deps);
    expect(deps.findSubscriptions).toHaveBeenCalledWith(["b"]);
  });
  it("skips users who muted the room", async () => {
    const deps = makeDeps({ mutedUserIds: vi.fn(async () => ["a"]) });
    await pushForMessage({ ...msg, room: "general" }, deps);
    expect(deps.mutedUserIds).toHaveBeenCalledWith("general", ["a", "b"]);
    expect(deps.findSubscriptions).toHaveBeenCalledWith(["b"]);
  });
  it("a muted DM sends nothing", async () => {
    const deps = makeDeps({ mutedUserIds: vi.fn(async () => ["r"]) });
    await pushForMessage({ ...msg, room: "dm_s_r" }, deps);
    expect(deps.send).not.toHaveBeenCalled();
  });
  it("does not look up mutes when nobody would be notified", async () => {
    const deps = makeDeps();
    await pushForMessage({ ...msg, room: "dm_s_r", isViewing: () => true }, deps);
    expect(deps.mutedUserIds).not.toHaveBeenCalled();
  });
  it("sends nothing when everyone is viewing", async () => {
    const deps = makeDeps();
    await pushForMessage({ ...msg, room: "dm_s_r", isViewing: () => true }, deps);
    expect(deps.send).not.toHaveBeenCalled();
  });
  it("does nothing without VAPID keys (default deps)", async () => {
    delete process.env.VAPID_PUBLIC_KEY;
    const find = vi.spyOn(PushSubscription, "find");
    const distinct = vi.spyOn(PushSubscription, "distinct");
    await pushForMessage({ ...msg, room: "general" });
    expect(find).not.toHaveBeenCalled();
    expect(distinct).not.toHaveBeenCalled();
  });
  it("never throws", async () => {
    const deps = makeDeps({ subscribedUserIds: vi.fn(async () => { throw new Error("db"); }) });
    await expect(pushForMessage({ ...msg, room: "general" }, deps)).resolves.toBeUndefined();
  });
});

// ---- controller -------------------------------------------------------------

const run = async (fn: any, req: any) => {
  const res: any = { statusCode: 200, body: undefined };
  res.status = (c: number) => { res.statusCode = c; return res; };
  res.json = (b: unknown) => { res.body = b; return res; };
  let err: any;
  await fn({ userData: { userId: "u1" }, body: {}, ...req }, res, (e: unknown) => { err = e; });
  return { res, err };
};
const configure = () => {
  process.env.VAPID_PUBLIC_KEY = "pub";
  process.env.VAPID_PRIVATE_KEY = "priv";
  process.env.VAPID_SUBJECT = "mailto:a@b.co";
};

describe("push controller", () => {
  it("publicKey reports disabled without keys", async () => {
    delete process.env.VAPID_PUBLIC_KEY;
    const { res } = await run(publicKey, {});
    expect(res.body).toEqual({ enabled: false, publicKey: null });
  });
  it("publicKey returns the key when configured, never the private one", async () => {
    configure();
    const { res } = await run(publicKey, {});
    expect(res.body).toEqual({ enabled: true, publicKey: "pub" });
  });

  it("subscribe: 503 when not configured", async () => {
    delete process.env.VAPID_PUBLIC_KEY;
    const { err } = await run(subscribe, { body: { subscription: { endpoint: FCM, keys: KEYS } } });
    expect(statusOf(err)).toBe(503);
  });
  it("subscribe: 422 on a bad subscription", async () => {
    configure();
    const up = vi.spyOn(PushSubscription, "findOneAndUpdate");
    const { err } = await run(subscribe, { body: { subscription: { endpoint: "https://evil.com/x", keys: KEYS } } });
    expect(statusOf(err)).toBe(422);
    expect(up).not.toHaveBeenCalled();
  });
  it("subscribe: upserts by endpoint for the caller and returns 201", async () => {
    configure();
    const up = vi.spyOn(PushSubscription, "findOneAndUpdate").mockResolvedValue(null as any);
    const chain: any = { sort: () => chain, select: () => chain, lean: async () => [{ _id: 1 }] };
    vi.spyOn(PushSubscription, "find").mockReturnValue(chain);
    const del = vi.spyOn(PushSubscription, "deleteMany");
    const { res, err } = await run(subscribe, { body: { subscription: { endpoint: FCM, keys: KEYS } } });
    expect(err).toBeUndefined();
    expect(res.statusCode).toBe(201);
    expect(up).toHaveBeenCalledWith(
      { endpoint: FCM },
      { userId: "u1", p256dh: KEYS.p256dh, auth: KEYS.auth },
      expect.objectContaining({ upsert: true }),
    );
    expect(del).not.toHaveBeenCalled();
  });
  it("subscribe: prunes devices beyond the cap, keeping the newest", async () => {
    configure();
    vi.spyOn(PushSubscription, "findOneAndUpdate").mockResolvedValue(null as any);
    const rows = Array.from({ length: MAX_SUBSCRIPTIONS_PER_USER + 2 }, (_, i) => ({ _id: i }));
    const chain: any = { sort: () => chain, select: () => chain, lean: async () => rows };
    vi.spyOn(PushSubscription, "find").mockReturnValue(chain);
    const del = vi.spyOn(PushSubscription, "deleteMany").mockResolvedValue({} as any);
    await run(subscribe, { body: { subscription: { endpoint: FCM, keys: KEYS } } });
    expect(del).toHaveBeenCalledWith({ _id: { $in: [MAX_SUBSCRIPTIONS_PER_USER, MAX_SUBSCRIPTIONS_PER_USER + 1] } });
  });
  it("subscribe: 500 when the database fails", async () => {
    configure();
    vi.spyOn(PushSubscription, "findOneAndUpdate").mockRejectedValue(new Error("db"));
    const { err } = await run(subscribe, { body: { subscription: { endpoint: FCM, keys: KEYS } } });
    expect(statusOf(err)).toBe(500);
  });

  it("unsubscribe: only deletes the caller's own endpoint", async () => {
    const del = vi.spyOn(PushSubscription, "deleteOne").mockResolvedValue({} as any);
    const { res } = await run(unsubscribe, { body: { endpoint: FCM } });
    expect(del).toHaveBeenCalledWith({ endpoint: FCM, userId: "u1" });
    expect(res.body).toEqual({ ok: true });
  });
  it.each([[undefined], [5], [""], ["x".repeat(2049)]])("unsubscribe: 422 for endpoint %j", async (endpoint) => {
    const { err } = await run(unsubscribe, { body: { endpoint } });
    expect(statusOf(err)).toBe(422);
  });
});

describe("pushForMessage @mentions", () => {
  const msg = { senderUserId: "s", senderName: "Sender", text: "hey @A", canJoin: () => true, isViewing: () => false };

  it("a mention reaches someone who muted the room, with its own title", async () => {
    const deps = makeDeps({ mutedUserIds: vi.fn(async () => ["a", "b"]) });
    await pushForMessage({ ...msg, room: "general", mentionedUserIds: ["a"] }, deps);
    expect(deps.send).toHaveBeenCalledTimes(1);
    const sent = JSON.parse((deps.send as any).mock.calls[0][1]);
    expect(sent.title).toBe("Sender mentioned you in # general");
    expect(sent.tag).toBe("general:mention");
    expect(deps.findSubscriptions).toHaveBeenCalledWith(["a"]);
  });
  it("mentioned and other users get different payloads", async () => {
    const deps = makeDeps();
    await pushForMessage({ ...msg, room: "general", mentionedUserIds: ["a"] }, deps);
    const titles = (deps.send as any).mock.calls.map((c: any[]) => JSON.parse(c[1]).title).sort();
    expect(titles).toEqual(["# general", "Sender mentioned you in # general"]);
  });
  it("a mentioned person who is looking at Relay gets no push", async () => {
    const deps = makeDeps();
    await pushForMessage({ ...msg, room: "general", mentionedUserIds: ["a"], isViewing: (id) => id === "a" }, deps);
    expect(deps.findSubscriptions).not.toHaveBeenCalledWith(expect.arrayContaining(["a"]));
  });
  it("cannot mention someone who may not join the room", async () => {
    const deps = makeDeps();
    await pushForMessage({ ...msg, room: "secret", mentionedUserIds: ["x"], canJoin: (_r, id) => id === "b" }, deps);
    expect(deps.findSubscriptions).toHaveBeenCalledWith(["b"]);
  });
  it("mentions are ignored in a DM", async () => {
    const deps = makeDeps();
    await pushForMessage({ ...msg, room: "dm_s_r", mentionedUserIds: ["r"] }, deps);
    const sent = JSON.parse((deps.send as any).mock.calls[0][1]);
    expect(sent.title).toBe("Sender");
  });
});

describe("buildPushPayload mention", () => {
  it("clips long text and names the room", () => {
    const p = buildPushPayload({ room: "tech", senderName: "Alan", text: "x".repeat(300), mention: true });
    expect(p.title).toBe("Alan mentioned you in # tech");
    expect(p.body.length).toBeLessThanOrEqual(100);
  });
});
