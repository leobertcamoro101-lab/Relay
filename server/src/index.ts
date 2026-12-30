// ============================================
// Entry point — one HTTP server serving:
//   - REST routes (add your own — login/signup, etc.)
//     via the Express app below
//   - The WebSocket chat protocol (below), upgraded
//     on that same port
//
// Protocol (mirrors client/src/hooks/useWebSocket.ts):
//   client -> server: JOIN, MESSAGE, TYPING, SWITCH_ROOM
//   server -> client: WELCOME, MESSAGE, USER_JOINED,
//                      USER_LEFT, TYPING, ROOM_SWITCHED
// ============================================
import "./instrument.js";
import jwt from "jsonwebtoken";
import User from "./models/user.js";
import mongoose from "mongoose";
import "dotenv/config";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
// import express from "express";
import type { ClientMessage, ServerMessage, Attachment } from "./types.js";
import Message, { getRecentMessages } from "./models/messages.js";
import {
  type ClientState,
  joinRoom,
  leaveRoom,
  getRoomMembers,
  getRoomUsers,
  getRoomOnlineCount,
  canJoinRoom,   // NEW
} from "./state.js";
import { connectDB } from "./db.js";
import { loadCustomRooms } from "./models/room.js";
import { deleteAttachmentFile } from "./util/attachment-cleanup.js";
import { sanitizeAttachment } from "./util/attachment.js";
import { isAllowedReaction, normalizeReactions } from "./util/reactions.js";
import { buildReplySnapshot, isValidMessageId } from "./util/reply.js";
import { cleanString } from "./util/clean-string.js";
import { isSessionCurrent } from "./util/session.js";
import { getUnreadRecipients } from "./util/unread.js";
import { getUnreadSnapshot, markRoomRead, getRoomReadMarks } from "./models/read-state.js";
import { getReceiptOptOuts } from "./models/receipt-optout.js";
import { onReceiptSettingChanged } from "./util/receipt-settings.js";
import { buildReaders, displayName } from "./util/receipts.js";
import { sanitizeMentionIds, mentionsInText, type Mention } from "./util/mentions.js";
import { parseDMRoomId } from "./util/dmRoom.js";
import { pushForMessage } from "./util/push.js";
import app from "./app.js";

const PORT = Number(process.env.PORT) || 8080;
const DEFAULT_ROOM = "general";

// Same allowlist app.ts's CORS middleware uses — kept in sync manually
// since this file doesn't share module scope with app.ts.
const ALLOWED_ORIGINS = ["http://localhost:5173", process.env.FRONTEND_URL];

// Render sits behind a proxy, so the real client IP comes from
// X-Forwarded-For, not the raw socket address.
function getClientIp(request: http.IncomingMessage): string {
  const forwarded = request.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return request.socket.remoteAddress ?? "unknown";
}

// Caps concurrent WebSocket connections per IP. The per-message rate
// limiter inside each connection only throttles one socket at a time —
// without this, someone could open many sockets to multiply their
// effective message budget. Kept generous since several people can
// legitimately share one public IP behind an office/school network or
// mobile carrier NAT.
const MAX_CONNECTIONS_PER_IP = 20; // raise if you want to raise the limit
const connectionsByIp = new Map<string, number>();

function send(ws: WebSocket, message: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
}

function broadcast(
  room: string,
  message: ServerMessage,
  excludeUserId?: string,
): void {
  for (const member of getRoomMembers(room)) {
    if (member.id === excludeUserId) continue;
    send(member.ws, message);
  }
}

// Every joined connection, so a message can ping people who are in a different
// room (see notifyUnread). Added on JOIN, removed on close.
const activeClients = new Set<ClientState>();

// When each connection's tab was hidden (absent = visible). While hidden, the
// open room counts as unread, and leaving it marks it read only up to this time.
const hiddenSince = new WeakMap<ClientState, number>();
const readAt = (c: ClientState): Date => new Date(hiddenSince.get(c) ?? Date.now());

// Web push for people who aren't looking at Relay (closed tab, phone locked).
// Anyone with a visible Relay tab is skipped: they already get the unread dot.
function notifyPush(room: string, sender: ClientState, text: string, attachmentName?: string, mentionedUserIds: string[] = []): void {
  const viewing = new Set<string>();
  for (const c of activeClients) if (!hiddenSince.has(c)) viewing.add(c.userId);
  void pushForMessage({
    room,
    senderUserId: sender.userId,
    senderName: sender.username,
    text,
    attachmentName,
    canJoin: canJoinRoom,
    isViewing: (userId) => viewing.has(userId),
    mentionedUserIds,
  });
}

// Read receipts. Only connections that asked for them (JOIN.receipts) get them,
// so older clients see no new message types.
const wantsReceipts = new WeakSet<ClientState>();

// Tells everyone in `room` who has seen what. Best effort: never throws.
async function pushReceipts(room: string): Promise<void> {
  try {
    const members = getRoomMembers(room);
    if (!members.some((m) => wantsReceipts.has(m))) return;
    const marks = await getRoomReadMarks(room);
    const present = members.map((m) => {
      const h = hiddenSince.get(m);
      return { userId: m.userId, visible: h === undefined, hiddenAt: h };
    });
    const names: Record<string, string> = {};
    for (const m of members) names[m.userId] = m.username;
    const missing = [...new Set(marks.map((k) => k.userId))].filter((id) => !names[id]);
    if (missing.length > 0 && mongoose.connection.readyState === 1) {
      const users = await User.find({ _id: { $in: missing } }).select("name firstName lastName").lean();
      for (const u of users) {
        const n = displayName(u);
        if (n) names[String(u._id)] = n;
      }
    }
    // People who turned off "Send read receipts" never show up as having seen anything.
    const hide = await getReceiptOptOuts([...new Set([...marks.map((k) => k.userId), ...present.map((p) => p.userId)])]);
    const readers = buildReaders({ marks, present, names, hide });
    for (const m of getRoomMembers(room)) {
      if (wantsReceipts.has(m)) send(m.ws, { type: "READ_RECEIPTS", room, readers });
    }
  } catch (err) {
    console.error("Failed to send read receipts:", err);
  }
}
// Someone changed "Send read receipts": refresh the rooms they are in right away.
onReceiptSettingChanged((userId) => {
  const rooms = new Set<string>();
  for (const c of activeClients) if (c.userId === userId) rooms.add(c.room);
  for (const room of rooms) void pushReceipts(room);
});

// Saves the read marker first, so the receipt reflects it.
const markReadThenReceipts = (userId: string, room: string, at: Date = new Date()): void => {
  void markRoomRead(userId, room, at).then(() => pushReceipts(room));
};

function notifyUnread(room: string, senderUserId: string, timestamp: number, mentionedUserIds: string[] = []): void {
  for (const c of getUnreadRecipients(activeClients, room, senderUserId, canJoinRoom, (c) => hiddenSince.has(c))) {
    send(c.ws, mentionedUserIds.includes(c.userId) ? { type: "UNREAD", room, timestamp, mention: true } : { type: "UNREAD", room, timestamp });
  }
}

// ---- HTTP (REST routes: add login/signup, etc. here) ----
// const app = express();
// app.use(express.json());
const server = http.createServer(app);

// ---- WebSocket (chat protocol) — shares the same port ----
// maxPayload caps a single incoming frame at 64KB — comfortably more than
// a 500-char chat message needs, well short of the library's 100MB
// default, which would otherwise let one client burn CPU/memory parsing
// giant frames.
//
// NOTE: this is unrelated to file size — attachments go over the separate
// REST upload endpoint (POST /api/upload) as multipart form data, never
// through this WebSocket connection. A MESSAGE frame only ever carries an
// attachment's url/name/type/size (a few hundred bytes at most), not the
// file's actual bytes, so 64KB stays plenty even with attachments.
const wss = new WebSocketServer({ server, maxPayload: 64 * 1024 });

// Last line of defence: log a bug in a handler instead of letting one bad
// frame take the whole server (and every connected user) down.
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection:", reason);
});

wss.on("error", (err) => {
  console.error("WebSocketServer error:", err);
});

wss.on("connection", (ws: WebSocket, request) => {
  // Reject sockets opened from a page we don't recognize. Auth still runs
  // on JOIN below, so this is defense-in-depth rather than the primary
  // protection — but there's no reason to accept connections from
  // arbitrary origins at all.
  const origin = request.headers.origin;
  if (origin && !ALLOWED_ORIGINS.includes(origin)) {
    ws.close(4003, "Origin not allowed");
    return;
  }

  const clientIp = getClientIp(request);
  const currentConnections = connectionsByIp.get(clientIp) ?? 0;
  if (currentConnections >= MAX_CONNECTIONS_PER_IP) {
    ws.close(4008, "Too many connections from this network");
    return;
  }
  connectionsByIp.set(clientIp, currentConnections + 1);

  // An unhandled 'error' event on an EventEmitter is an uncaught
  // exception in Node — without this listener, a malformed frame from a
  // single client could crash the whole server for everyone connected.
  ws.on("error", (err) => {
    console.error("WebSocket connection error:", err);
  });

  // Populated once this connection sends JOIN.
  let client: ClientState | null = null;

  // At most RATE_LIMIT_MAX_MESSAGES every RATE_LIMIT_WINDOW_MS, per
  // connection. Stops one compromised or malicious client from flooding
  // the DB and every other room member with writes/broadcasts. Also
  // covers repeated JOIN spam on one already-open socket, since the check
  // runs before the switch statement below.
  const RATE_LIMIT_WINDOW_MS = 10_000;
  const RATE_LIMIT_MAX_MESSAGES = 30; // ~3/sec sustained, bursts of 30 allowed (change 30 if want to raise limit)
  let windowStart = Date.now();
  let messageCount = 0;

  ws.on("message", async (raw) => {
    const now = Date.now();
    if (now - windowStart > RATE_LIMIT_WINDOW_MS) {
      windowStart = now;
      messageCount = 0;
    }
    if (++messageCount > RATE_LIMIT_MAX_MESSAGES) {
      return; // silently drop — no need to tell a flooder they've been throttled
    }

    let data: ClientMessage;
    try {
      data = JSON.parse(raw.toString());
    } catch {
      return; // ignore malformed frames
    }
    if (!data || typeof data !== "object") return; // e.g. the JSON text "null" or 5

    switch (data.type) {
      case "JOIN": {
      const token = data.token;
      const room = cleanString(data.room, 100) || DEFAULT_ROOM;
      if (!token || typeof token !== "string") return;

      let decoded: { userId: string; email: string; pv?: string };
      try {
        decoded = jwt.verify(token, process.env.JWT_KEY as string, { algorithms: ["HS256"] }) as { userId: string; email: string };
      } catch {
        ws.close(4001, "Authentication failed");
        return;
      }

      let user;
      try {
        user = await User.findById(decoded.userId);
      } catch {
        ws.close(4001, "Authentication failed");
        return;
      }
      if (!user || !isSessionCurrent(decoded.pv, user.password)) {
        // unknown user, or the password changed after this token was issued
        ws.close(4001, "Authentication failed");
        return;
      }

      if (!canJoinRoom(room, decoded.userId)) {
        ws.close(4003, "Not a participant in this conversation");
        return;
      }

      const username = user.name.slice(0, 20);
      if (client) activeClients.delete(client); // a repeat JOIN replaces, never duplicates
      client = { ws, id: randomUUID(), userId: decoded.userId, username, room };
      activeClients.add(client);
      // A tab that connects while already hidden (e.g. refreshing a background
      // tab) hasn't seen the room: 0 means "read up to nothing new", so the
      // saved read marker doesn't move until the tab is shown.
      const joinedHidden = data.hidden === true;
      if (joinedHidden) hiddenSince.set(client, 0);
      else hiddenSince.delete(client);
      if (data.receipts === true) wantsReceipts.add(client);

      let history: Awaited<ReturnType<typeof getRecentMessages>> = [];
      try{
        history = await getRecentMessages(room);
      } catch(err){
        console.error("Failed to load message history on JOIN:", err);
        // fall through with empty history instead of hanging the client forever
      }

      joinRoom(room, client);

      // Saved unread state for the sidebar (skips the room being joined). Never
      // blocks joining: on any failure the client just starts with no dots.
      let unreadState: { unread: Record<string, number>; activity: Record<string, number>; mentions?: string[] } = {
        unread: {},
        activity: {},
      };
      try {
        unreadState = await getUnreadSnapshot(client.userId, room);
      } catch (err) {
        console.error("Failed to load unread state on JOIN:", err);
      }

      send(ws, {
        type: "WELCOME",
        userId: client.userId, // was: client.id
        username: client.username,
        room,
        users: getRoomUsers(room),
        onlineCount: getRoomOnlineCount(room),
        messages: history,
        ...unreadState,
      });

      // The user is now looking at this room, so it counts as read.
      if (!joinedHidden) markReadThenReceipts(client.userId, room);
      else void pushReceipts(room);

      broadcast(
        room,
        {
          type: "USER_JOINED",
          users: getRoomUsers(room),
          onlineCount: getRoomOnlineCount(room),
          username: client.username,
          timestamp: Date.now(),
        },
        client.id,
      );
      break;
    }

      case "MESSAGE": {
        if (!client) return;
        // The room may have been deleted while this person was still in it.
        if (!canJoinRoom(client.room, client.userId)) return;
        const text = cleanString(data.text, 500);
        // NEW — a message can now be an attachment with no caption at all,
        // so the old "!text -> return" guard would silently drop those.
        const attachment = sanitizeAttachment(data.attachment);
        if (!text && !attachment) return; // genuinely nothing to send

        // Optional reply: the quoted message must exist in the SAME room, so a
        // client can't pull text from another room into this one. A bad or
        // missing target just sends a normal message.
        let replyTo;
        if (isValidMessageId(data.replyTo)) {
          try {
            const original = await Message.findOne({ _id: data.replyTo, room: client.room }).lean();
            if (original) replyTo = buildReplySnapshot(original);
          } catch {
            // lookup failed — fall through without a quote
          }
        }

        // @mentions (rooms only; a DM already notifies the other person). Each
        // picked id must be a real user who may be in this room, and their
        // "@name" must still be in the text.
        let mentions: Mention[] = [];
        const mentionIds = parseDMRoomId(client.room) ? [] : sanitizeMentionIds(data.mentions, client.userId);
        if (mentionIds.length > 0 && text && mongoose.connection.readyState === 1) {
          try {
            const found = await User.find({ _id: { $in: mentionIds } }).select("name firstName lastName").lean();
            const candidates = found
              .map((u) => ({ userId: String(u._id), username: displayName(u) }))
              .filter((m) => m.username && canJoinRoom(client!.room, m.userId));
            mentions = mentionsInText(candidates, text);
          } catch {
            // lookup failed: send the message without mentions
          }
        }

        let saved;
        try {
          saved = await Message.create({
            room: client.room,
            userId: client.userId,
            username: client.username,
            text,
            attachment, // NEW
            replyTo,
            ...(mentions.length > 0 ? { mentions } : {}),
          });
        } catch {
          return; // don't broadcast something that failed to save
        }

        broadcast(client.room, {
          type: "MESSAGE",
          id: saved.id,  // was: randomUUID() — now matches what history will return
          userId: client.userId, // was: client.id
          username: client.username,
          text,
          timestamp: saved.createdAt.getTime(), // was: Date.now() — same reasoning, use the persisted time
          attachment: saved.attachment, // NEW
          replyTo: saved.replyTo ?? undefined,
          mentions: mentions.length > 0 ? mentions : undefined,
        });
        const mentionedIds = mentions.map((m) => m.userId);
        notifyUnread(client.room, client.userId, saved.createdAt.getTime(), mentionedIds);
        notifyPush(client.room, client, text, saved.attachment?.name, mentionedIds);
        break;
      }

      case "VISIBILITY": {
        if (!client) return;
        if (data.visible === false) {
          if (!hiddenSince.has(client)) {
            hiddenSince.set(client, Date.now());
            void pushReceipts(client.room);
          }
        } else if (hiddenSince.has(client)) {
          hiddenSince.delete(client);
          markReadThenReceipts(client.userId, client.room); // looking again: read
        }
        break;
      }

      case "TYPING": {
        if (!client) return;
        broadcast(
          client.room,
          {
            type: "TYPING",
            userId: client.userId,  // was: client.id
            username: client.username,
            isTyping: !!data.isTyping,
          },
          client.id,
        );
        break;
      }

      case "SWITCH_ROOM": {
        if (!client) return;
        const newRoom = cleanString(data.room, 100);
        if (!newRoom || newRoom === client.room) return;
        if (!canJoinRoom(newRoom, client.userId)) return; // NEW — silently ignore, don't leak that the room exists

        const oldRoom = client.room;
        // Leaving a room means everything in it was seen; entering one reads it.
        // (up to when the tab was hidden, if it is)
        markReadThenReceipts(client.userId, oldRoom, readAt(client));
        markReadThenReceipts(client.userId, newRoom, readAt(client));
        leaveRoom(oldRoom, client.id);
        broadcast(oldRoom, {
          type: "USER_LEFT",
          users: getRoomUsers(oldRoom),
          onlineCount: getRoomOnlineCount(oldRoom),
          userId: client.userId, // was: client.id
          username: client.username,
          timestamp: Date.now(),
        });

        client.room = newRoom;

        let history: Awaited<ReturnType<typeof getRecentMessages>> = [];
        try {
          history = await getRecentMessages(newRoom);
        } catch (err) {
          console.error("Failed to load message history on JOIN:", err);
          // fall through with empty history instead of hanging the client forever
        }
        joinRoom(newRoom, client);

        send(ws, {
          type: "ROOM_SWITCHED",
          room: newRoom,
          users: getRoomUsers(newRoom),
          onlineCount: getRoomOnlineCount(newRoom),
          messages: history,
        });

        broadcast(
          newRoom,
          {
            type: "USER_JOINED",
            users: getRoomUsers(newRoom),
            onlineCount: getRoomOnlineCount(newRoom),
            username: client.username,
            timestamp: Date.now(),
          },
          client.id,
        );
        break;
      }
      case "EDIT_MESSAGE": {
        if (!client) return;
        if (!isValidMessageId(data.id)) return;
        const text = cleanString(data.text, 500);

        // undefined -> keep, null -> remove, object -> replace (must be valid)
        const rawAttachment = data.attachment;
        const replacement =
          rawAttachment && typeof rawAttachment === "object"
            ? sanitizeAttachment(rawAttachment)
            : undefined;
        if (rawAttachment && typeof rawAttachment === "object" && !replacement) return; // malformed
        const removing = rawAttachment === null;

        let existing;
        try {
          // ownership check — only the sender can edit
          existing = await Message.findOne({ _id: data.id, userId: client.userId });
        } catch {
          return;
        }
        if (!existing) return; // not found, or not the owner — silently ignore

        // A message must still have text OR an attachment after the edit.
        const willHaveAttachment = removing ? false : !!(replacement ?? existing.attachment);
        if (!text && !willHaveAttachment) return;

        const update: Record<string, unknown> = { $set: { text, edited: true } };
        if (replacement) {
          (update.$set as Record<string, unknown>).attachment = replacement;
        } else if (removing) {
          update.$unset = { attachment: 1 };
        }

        let updated;
        try {
          updated = await Message.findOneAndUpdate(
            { _id: data.id, userId: client.userId },
            update,
            { returnDocument: "after" },
          );
        } catch {
          return;
        }
        if (!updated) return;

        // The previous file is orphaned if it was removed or replaced. Done
        // after the DB update + broadcast data is ready, and not awaited, so
        // a slow/failed Cloudinary call never delays or breaks the edit.
        if ((removing || replacement) && existing.attachment?.url !== updated.attachment?.url) {
          void deleteAttachmentFile(existing.attachment?.url);
        }

        broadcast(client.room, {
          type: "MESSAGE_EDITED",
          id: String(updated._id),
          text: updated.text,
          attachment: updated.attachment ?? null,
        });
        break;
      }

      case "TOGGLE_REACTION": {
        if (!client) return;
        if (!isValidMessageId(data.id)) return;
        if (!isAllowedReaction(data.emoji)) return;
        const emoji = data.emoji;

        // Anyone in the room can react to any message in that room; the room
        // filter stops reacting to messages from rooms you're not in.
        const filter = { _id: data.id, room: client.room };
        let existing;
        try {
          existing = await Message.findOne(filter).select("reactions").lean();
        } catch {
          return;
        }
        if (!existing) return;

        const hasReacted = (existing.reactions?.[emoji] ?? []).includes(client.userId);
        const path = `reactions.${emoji}`;
        let updated;
        try {
          updated = await Message.findOneAndUpdate(
            filter,
            hasReacted
              ? { $pull: { [path]: client.userId } }
              : { $addToSet: { [path]: client.userId } },
            { returnDocument: "after" },
          ).lean();
        } catch {
          return;
        }
        if (!updated) return;

        broadcast(client.room, {
          type: "REACTIONS_UPDATED",
          id: String(updated._id),
          reactions: normalizeReactions(updated.reactions),
        });
        break;
      }

      case "DELETE_MESSAGE": {
        if (!client) return;
        if (!isValidMessageId(data.id)) return;

        let deleted;
        try {
          deleted = await Message.findOneAndDelete({
            _id: data.id,
            userId: client.userId, // ownership check — only the sender can delete
          });
        } catch {
          return;
        }
        if (!deleted) return;

        void deleteAttachmentFile(deleted.attachment?.url); // message gone -> its file is orphaned

        broadcast(client.room, {
          type: "MESSAGE_DELETED",
          id: String(deleted._id),
        });
        break;
      }
    }
  });

  ws.on("close", () => {
    const count = connectionsByIp.get(clientIp) ?? 1;
    if (count <= 1) {
      connectionsByIp.delete(clientIp);
    } else {
      connectionsByIp.set(clientIp, count - 1);
    }
    if (!client) return;
    activeClients.delete(client);
    markReadThenReceipts(client.userId, client.room, readAt(client));
    leaveRoom(client.room, client.id);
    broadcast(client.room, {
      type: "USER_LEFT",
      users: getRoomUsers(client.room),
      onlineCount: getRoomOnlineCount(client.room),
      userId: client.userId, // was: client.id
      username: client.username,
      timestamp: Date.now(),
    });
  });
});

async function main() {
  await connectDB();
  try {
    await loadCustomRooms(); // user-created rooms, so canJoinRoom() knows them
  } catch (err) {
    console.error("Failed to load custom rooms:", err);
  }
  server.listen(PORT, () => {
    console.log(
      `Relay server listening on http://localhost:${PORT} (HTTP + WebSocket)`,
    );
  });
}

// Tests import `server`/`wss` directly and drive them with real ws clients
// against an ephemeral port (server.listen(0, ...)) — they never want this
// module to also connect to the real database or bind to the real PORT on
// import, so this only runs outside the test environment. Vitest sets
// NODE_ENV=test automatically.
if (process.env.NODE_ENV !== "test") {
  main();
}

export { server, wss };
