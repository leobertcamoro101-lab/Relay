import { Response, NextFunction } from "express";
import HttpError from "../models/http-error.js";
import Message from "../models/messages.js";
import { AuthRequest } from "../middleware/check-auth.js";
import { canJoinRoom } from "../state.js";
import { escapeRegex, parseSearchQuery, MAX_RESULTS } from "../util/search.js";
import logger from "../util/logger.js";

// GET /api/messages/search?room=<roomId>&q=<text>
// Newest-first matches in ONE room, on the message text or the attachment's
// file name. Uses the same access rule as joining the room over the WebSocket,
// so nobody can search a DM they aren't in.
const searchMessages = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const myId = req.userData?.userId;
  const room = req.query.room;
  const q = parseSearchQuery(req.query.q);

  if (!myId || typeof room !== "string" || !room || room.length > 100 || !q) {
    return next(new HttpError("Invalid search request.", 422));
  }
  if (!canJoinRoom(room, myId)) {
    return next(new HttpError("You are not allowed to search this conversation.", 403));
  }

  const pattern = new RegExp(escapeRegex(q), "i");

  let docs;
  try {
    docs = await Message.find({
      room,
      $or: [{ text: pattern }, { "attachment.name": pattern }],
    })
      .sort({ createdAt: -1 })
      .limit(MAX_RESULTS)
      .lean();
  } catch (err) {
    logger.error({ err }, "Message search failed");
    return next(new HttpError("Could not search messages.", 500));
  }

  res.json({
    results: docs.map((m) => ({
      type: "MESSAGE" as const,
      id: String(m._id),
      userId: m.userId,
      username: m.username,
      text: m.text,
      timestamp: m.createdAt.getTime(),
      edited: m.edited,
      attachment: m.attachment,
    })),
  });
};

export { searchMessages };
