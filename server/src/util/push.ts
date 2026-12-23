import * as webpushModule from "web-push";
import PushSubscription from "../models/push-subscription.js";
import RoomMute from "../models/room-mute.js";
import logger from "./logger.js";
import { parseDMRoomId } from "./dmRoom.js";

// web-push is a CommonJS package. Depending on how the server is run (tsx, ts-node,
// compiled ESM, Node's own TypeScript support) a default import of it is not always
// available, so take the default when there is one and the named exports otherwise.
const webpush: typeof webpushModule =
  (webpushModule as unknown as { default?: typeof webpushModule }).default ?? webpushModule;

// Web Push: lets the browser show a notification when Relay isn't open (closed
// tab, phone in a pocket). The browser hands us a subscription (an endpoint on
// its vendor's push service plus two keys); we store it per user and, when a
// message arrives for someone who isn't looking at the app, send it through
// that endpoint, signed with our VAPID key.

export const MAX_SUBSCRIPTIONS_PER_USER = 10; // phones, laptops, a few browsers each
export const PUSH_ROOM_MESSAGES = true; // false: push only for direct messages
const TTL_SECONDS = 60 * 60 * 4; // drop it if the device stays offline for 4 hours
const SEND_TIMEOUT_MS = 8000;

// ---- configuration --------------------------------------------------------

export const isPushConfigured = (): boolean =>
  !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);

export const getPublicKey = (): string | null =>
  isPushConfigured() ? (process.env.VAPID_PUBLIC_KEY as string) : null;

let vapidReady = false;
function ensureVapid(): boolean {
  if (!isPushConfigured()) return false;
  if (!vapidReady) {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT as string,
      process.env.VAPID_PUBLIC_KEY as string,
      process.env.VAPID_PRIVATE_KEY as string,
    );
    vapidReady = true;
  }
  return true;
}

// ---- validating what a client sends ---------------------------------------

// The server POSTs to whatever endpoint a client registers, so only the real
// browser push services are accepted. Without this, any signed-in user could
// make the server send requests to an address of their choosing.
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge, Opera, Samsung Internet, Brave
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/, // Firefox
  /\.push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/, // Safari / iOS home-screen apps
  /\.push\.apple\.com$/,
  /\.notify\.windows\.com$/, // older Edge (WNS)
];

export function isAllowedPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== "string" || endpoint.length === 0 || endpoint.length > 2048) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  if (url.port && url.port !== "443") return false;
  return PUSH_HOSTS.some((re) => re.test(url.hostname));
}

const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;

export interface ParsedSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export function parseSubscription(raw: unknown): ParsedSubscription | { error: string } {
  const s = raw as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  if (!s || typeof s !== "object") return { error: "Invalid push subscription." };
  if (!isAllowedPushEndpoint(s.endpoint)) return { error: "Unsupported push service." };
  const p256dh = s.keys?.p256dh;
  const auth = s.keys?.auth;
  const ok = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 200 && BASE64URL.test(v);
  if (!ok(p256dh) || !ok(auth)) return { error: "Invalid push subscription keys." };
  return { endpoint: s.endpoint, p256dh, auth };
}

// ---- what to send, and to whom --------------------------------------------

export interface PushPayload {
  title: string;
  body: string;
  room: string; // the page opens this room when the notification is clicked
  tag: string; // same tag replaces the earlier notification instead of stacking
}

const clip = (text: string, max = 100) => (text.length > max ? text.slice(0, max - 1) + "…" : text);

export function buildPushPayload(opts: {
  room: string;
  senderName: string;
  text?: string;
  attachmentName?: string;
  mention?: boolean; // this person was @mentioned
}): PushPayload {
  const { room, senderName, text, attachmentName, mention } = opts;
  const what = text?.trim() || (attachmentName ? `📎 ${attachmentName}` : "New message");
  const isDM = parseDMRoomId(room) !== null;
  if (mention && !isDM) {
    return {
      title: `${senderName} mentioned you in # ${room}`,
      body: clip(what),
      room,
      tag: `${room}:mention`, // its own tag: a mention is not replaced by ordinary room messages
    };
  }
  return {
    title: isDM ? senderName : `# ${room}`,
    body: clip(isDM ? what : `${senderName}: ${what}`),
    room,
    tag: room,
  };
}

// Not the sender, only people allowed in the room, and nobody who is looking at
// Relay right now (they already get the in-app unread dot and notification).
export function pushRecipientIds(opts: {
  room: string;
  senderUserId: string;
  candidates: Iterable<string>;
  canJoin: (room: string, userId: string) => boolean;
  isViewing: (userId: string) => boolean;
}): string[] {
  const out = new Set<string>();
  for (const id of opts.candidates) {
    if (id === opts.senderUserId) continue;
    if (!opts.canJoin(opts.room, id)) continue;
    if (opts.isViewing(id)) continue;
    out.add(id);
  }
  return [...out];
}

// ---- sending --------------------------------------------------------------

interface StoredSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushDeps {
  findSubscriptions(userIds: string[]): Promise<StoredSubscription[]>;
  subscribedUserIds(): Promise<string[]>;
  // Which of these users have muted the room (they get no push for it).
  mutedUserIds(room: string, userIds: string[]): Promise<string[]>;
  send(sub: StoredSubscription, payload: string): Promise<unknown>;
  remove(endpoint: string): Promise<unknown>;
}

export const defaultPushDeps: PushDeps = {
  findSubscriptions: (userIds) =>
    PushSubscription.find({ userId: { $in: userIds } })
      .select("endpoint p256dh auth")
      .lean() as Promise<StoredSubscription[]>,
  subscribedUserIds: () => PushSubscription.distinct("userId") as Promise<string[]>,
  mutedUserIds: async (room, userIds) => {
    const docs = await RoomMute.find({ room, userId: { $in: userIds } }).select("userId").lean();
    return docs.map((d) => d.userId);
  },
  send: (sub, payload) =>
    webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, {
      TTL: TTL_SECONDS,
      timeout: SEND_TIMEOUT_MS,
    }),
  remove: (endpoint) => PushSubscription.deleteOne({ endpoint }),
};

// Sends `payload` to every device of the given users. 404/410 mean the browser
// dropped the subscription (app uninstalled, permission revoked), so it is
// forgotten. Never throws: a failed push must not affect chat.
export async function sendPushToUsers(
  userIds: string[],
  payload: PushPayload,
  deps: PushDeps = defaultPushDeps,
): Promise<void> {
  if (userIds.length === 0) return;
  try {
    const subs = await deps.findSubscriptions(userIds);
    const body = JSON.stringify(payload);
    await Promise.allSettled(
      subs.map(async (sub) => {
        try {
          await deps.send(sub, body);
        } catch (err) {
          const status = (err as { statusCode?: number })?.statusCode;
          if (status === 404 || status === 410) {
            await deps.remove(sub.endpoint).catch(() => {});
          } else {
            logger.warn({ status }, "Push send failed");
          }
        }
      }),
    );
  } catch (err) {
    logger.error({ err }, "Push send failed");
  }
}

// Called for every new message. `isViewing` says whether a user currently has
// Relay open and visible. Safe to call without awaiting.
export async function pushForMessage(
  opts: {
    room: string;
    senderUserId: string;
    senderName: string;
    text?: string;
    attachmentName?: string;
    canJoin: (room: string, userId: string) => boolean;
    isViewing: (userId: string) => boolean;
    mentionedUserIds?: string[]; // @mentioned people: pushed even if the room is muted
  },
  deps: PushDeps = defaultPushDeps,
): Promise<void> {
  try {
    if (deps === defaultPushDeps && !ensureVapid()) return;
    const dm = parseDMRoomId(opts.room);
    const mentioned = new Set(dm ? [] : (opts.mentionedUserIds ?? []));
    if (!dm && !PUSH_ROOM_MESSAGES && mentioned.size === 0) return;
    const candidates =
      dm ?? [...new Set([...(PUSH_ROOM_MESSAGES ? await deps.subscribedUserIds() : []), ...mentioned])];
    let recipients = pushRecipientIds({ ...opts, candidates });
    if (recipients.length > 0) {
      // Muting silences a room, but not people who were @mentioned in it.
      const muted = new Set(await deps.mutedUserIds(opts.room, recipients));
      recipients = recipients.filter((id) => mentioned.has(id) || !muted.has(id));
    }
    const mentionRecipients = recipients.filter((id) => mentioned.has(id));
    const others = recipients.filter((id) => !mentioned.has(id));
    await sendPushToUsers(others, buildPushPayload(opts), deps);
    await sendPushToUsers(mentionRecipients, buildPushPayload({ ...opts, mention: true }), deps);
  } catch (err) {
    logger.error({ err }, "Push notification failed");
  }
}
