import mongoose, { Schema, Model } from "mongoose";
import Message from "./messages.js";
import { getAllRoomIds } from "../util/rooms.js";
import {
  dmRoomPattern,
  buildUnreadSnapshot,
  UNREAD_START,
  type RoomLast,
  type UnreadSnapshot,
} from "../util/read-state.js";

// One document per (user, room): the last time that user had the room open.
// Anything from other people newer than this is "unread" for them.
interface IReadState {
  userId: string;
  room: string;
  lastReadAt: Date;
}

const readStateSchema = new Schema<IReadState>({
  userId: { type: String, required: true },
  room: { type: String, required: true, maxlength: 100 },
  lastReadAt: { type: Date, required: true },
});
readStateSchema.index({ userId: 1, room: 1 }, { unique: true });

const ReadState: Model<IReadState> = mongoose.model("ReadState", readStateSchema);

// Skip quietly when there's no database connection (e.g. the websocket
// integration tests, which never connect) instead of letting Mongoose queue
// the call for ten seconds and then fail.
const dbReady = () => mongoose.connection.readyState === 1;

// Best-effort: a failure here must never break chat, so it only logs.
export async function markRoomRead(userId: string, room: string, at: Date = new Date()): Promise<void> {
  if (!dbReady()) return;
  try {
    // $max so an older timestamp can never move the marker backwards.
    await ReadState.updateOne({ userId, room }, { $max: { lastReadAt: at } }, { upsert: true });
  } catch (err) {
    console.error("Failed to save read marker:", err);
  }
}

// Everyone's saved read marker for one room (for read receipts).
export async function getRoomReadMarks(room: string): Promise<{ userId: string; lastReadAt: Date }[]> {
  if (!dbReady()) return [];
  const docs = await ReadState.find({ room }).select("userId lastReadAt").limit(200).lean();
  return docs.map((d) => ({ userId: d.userId, lastReadAt: d.lastReadAt }));
}

// Unread counts + newest-message times for every room this user can see:
// the public rooms (built-in and user-created) plus their DMs.
export async function getUnreadSnapshot(userId: string, excludeRoom: string): Promise<UnreadSnapshot & { mentions?: string[] }> {
  if (!dbReady()) return { unread: {}, activity: {} };

  const dm = dmRoomPattern(userId);
  const publicRooms = getAllRoomIds();
  const roomFilter = dm
    ? { $or: [{ room: { $in: publicRooms } }, { room: dm }] }
    : { room: { $in: publicRooms } };

  const [reads, lastDocs] = await Promise.all([
    ReadState.find({ userId }).lean(),
    Message.aggregate<{ _id: string; last: Date }>([
      { $match: roomFilter },
      { $group: { _id: "$room", last: { $max: "$createdAt" } } },
    ]),
  ]);

  const lastReadByRoom: Record<string, Date> = {};
  for (const r of reads) lastReadByRoom[r.room] = r.lastReadAt;
  const lasts: RoomLast[] = lastDocs.map((d) => ({ room: d._id, last: d.last }));

  const snapshot = await buildUnreadSnapshot({
    excludeRoom,
    lasts,
    lastReadByRoom,
    // Only other people's messages count; limit keeps it cheap in busy rooms.
    countSince: (room, since) =>
      Message.countDocuments(
        { room, userId: { $ne: userId }, createdAt: { $gt: since } },
        { limit: 100 },
      ),
  });

  // Which of those unread rooms hold an @mention of this user (a muted room
  // still shows a dot for those). Only added when there is one.
  const unreadRooms = Object.keys(snapshot.unread);
  if (unreadRooms.length === 0) return snapshot;
  const mentionDocs = await Message.find(
    { room: { $in: unreadRooms }, "mentions.userId": userId, userId: { $ne: userId } },
    { room: 1, createdAt: 1 },
  ).lean();
  const mentions = new Set<string>();
  for (const m of mentionDocs) {
    const since = lastReadByRoom[m.room] ?? UNREAD_START;
    if (m.createdAt.getTime() > since.getTime()) mentions.add(m.room);
  }
  return mentions.size > 0 ? { ...snapshot, mentions: [...mentions] } : snapshot;
}

export default ReadState;
