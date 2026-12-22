import { Response, NextFunction } from "express";
import HttpError from "../models/http-error.js";
import RoomMute from "../models/room-mute.js";
import { AuthRequest } from "../middleware/check-auth.js";
import { canJoinRoom } from "../state.js";
import { MAX_MUTES_PER_USER, isValidMuteRoomId } from "../util/mutes.js";
import logger from "../util/logger.js";

// GET /api/mutes: the rooms (and DMs) you have muted.
const getMutes = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const userId = req.userData?.userId;
  if (!userId) return next(new HttpError("Invalid request.", 422));
  try {
    const docs = await RoomMute.find({ userId }).select("room").lean();
    res.json({ rooms: docs.map((d) => d.room) });
  } catch (err) {
    logger.error({ err }, "Get mutes failed");
    return next(new HttpError("Could not fetch muted rooms.", 500));
  }
};

// PATCH /api/mutes/:room { muted: boolean }
// Muting needs a room you can actually be in (so nobody stores made-up rooms);
// unmuting is always allowed, which also lets you clear a deleted room.
const setMute = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const userId = req.userData?.userId;
  const room = req.params.room;
  const muted = req.body?.muted;
  if (!userId || !isValidMuteRoomId(room) || typeof muted !== "boolean") {
    return next(new HttpError("Invalid request.", 422));
  }

  try {
    if (!muted) {
      await RoomMute.deleteOne({ userId, room });
    } else {
      if (!canJoinRoom(room, userId)) return next(new HttpError("Room not found.", 404));
      const already = await RoomMute.exists({ userId, room });
      if (!already) {
        const count = await RoomMute.countDocuments({ userId });
        if (count >= MAX_MUTES_PER_USER) {
          return next(new HttpError("You have muted too many rooms. Unmute one first.", 422));
        }
        await RoomMute.updateOne({ userId, room }, { $setOnInsert: { userId, room } }, { upsert: true });
      }
    }
  } catch (err) {
    logger.error({ err }, "Set mute failed");
    return next(new HttpError("Could not save the mute setting.", 500));
  }
  res.json({ room, muted });
};

export { getMutes, setMute };
