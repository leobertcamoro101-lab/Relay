import Message from "../models/messages.js";
import ReadState from "../models/read-state.js";
import { deleteAttachmentFile } from "./attachment-cleanup.js";

// Removes everything that belonged to a deleted room: its messages, the files
// attached to them (Cloudinary), and every user's read marker for it. Best
// effort: the room itself is already gone, so a failure here only leaves
// orphaned data behind and must never fail the request.
export async function purgeRoom(
  roomId: string,
  deleteFile: (url?: string) => Promise<unknown> | unknown = deleteAttachmentFile,
): Promise<void> {
  try {
    const withFiles = await Message.find({ room: roomId, "attachment.url": { $exists: true } })
      .select("attachment.url")
      .lean();
    await Promise.allSettled(withFiles.map((m) => deleteFile(m.attachment?.url)));
    await Message.deleteMany({ room: roomId });
    await ReadState.deleteMany({ room: roomId });
  } catch (err) {
    console.error("Failed to purge room data:", err);
  }
}
