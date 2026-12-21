import Message from "../models/messages.js";
import mongoose from "mongoose";
import ReadState from "../models/read-state.js";
import RoomMute from "../models/room-mute.js";
import { deleteAttachmentFile } from "./attachment-cleanup.js";

// Removes everything that belonged to a deleted room: its messages, the files
// attached to them (Cloudinary), every user's read marker and mute for it. Best
// effort: the room itself is already gone, so a failure here only leaves
// orphaned data behind and must never fail the request.
//
// Order matters: deleteAttachmentFile refuses to delete a file while any
// message still points at its URL (a guard against someone aiming a message at
// another user's file). So the messages must be gone BEFORE their files are
// deleted, otherwise every file is skipped and stays in Cloudinary.
export async function purgeRoom(
  roomId: string,
  deleteFile: (url?: string) => Promise<unknown> | unknown = deleteAttachmentFile,
): Promise<void> {
  try {
    const withFiles = await Message.find({ room: roomId, "attachment.url": { $exists: true } })
      .select("attachment.url")
      .lean();
    const urls = [...new Set(withFiles.map((m) => m.attachment?.url).filter((u): u is string => !!u))];

    await Message.deleteMany({ room: roomId });
    await ReadState.deleteMany({ room: roomId });
    // Mutes of the deleted room. Skipped without a database connection (tests).
    if (mongoose.connection.readyState === 1) await RoomMute.deleteMany({ room: roomId });
    await Promise.allSettled(urls.map((url) => deleteFile(url)));
  } catch (err) {
    console.error("Failed to purge room data:", err);
  }
}
