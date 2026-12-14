import { Response, NextFunction } from "express";
import HttpError from "../models/http-error.js";
import Room from "../models/room.js";
import { AuthRequest } from "../middleware/check-auth.js";
import {
  parseRoomName,
  addCustomRoom,
  removeCustomRoom,
  MAX_CUSTOM_ROOMS,
  MAX_ROOMS_PER_USER,
} from "../util/rooms.js";
import { purgeRoom } from "../util/room-purge.js";
import logger from "../util/logger.js";

// Swappable in tests, so they never touch Cloudinary or other collections.
export const roomsDeps = { purgeRoom };

// GET /api/rooms: the custom rooms (the built-in ones are fixed in the client).
const getRooms = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const myId = req.userData?.userId;
  let rooms;
  try {
    rooms = await Room.find({}).sort({ createdAt: 1 }).lean();
  } catch (err) {
    logger.error({ err }, "Get rooms failed");
    return next(new HttpError("Could not fetch rooms.", 500));
  }
  res.json({ rooms: rooms.map((r) => ({ id: r.roomId, mine: r.createdBy === myId })) });
};

// POST /api/rooms { name }
const createRoom = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const myId = req.userData?.userId;
  if (!myId) return next(new HttpError("Invalid room request.", 422));

  const parsed = parseRoomName(req.body?.name);
  if ("error" in parsed) return next(new HttpError(parsed.error, 422));
  const { id } = parsed;

  try {
    const [total, mine] = await Promise.all([
      Room.countDocuments({}),
      Room.countDocuments({ createdBy: myId }),
    ]);
    if (total >= MAX_CUSTOM_ROOMS) {
      return next(new HttpError("The room limit has been reached.", 422));
    }
    if (mine >= MAX_ROOMS_PER_USER) {
      return next(new HttpError(`You can create up to ${MAX_ROOMS_PER_USER} rooms. Delete one first.`, 422));
    }
    await Room.create({ roomId: id, createdBy: myId });
  } catch (err: any) {
    if (err?.code === 11000) return next(new HttpError("A room with that name already exists.", 409));
    logger.error({ err }, "Create room failed");
    return next(new HttpError("Could not create the room.", 500));
  }

  addCustomRoom(id);
  logger.info({ userId: myId, roomId: id }, "Room created");
  res.status(201).json({ room: { id, mine: true } });
};

// DELETE /api/rooms/:id: creator only.
const deleteRoom = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const myId = req.userData?.userId;
  const id = req.params.id;

  let room;
  try {
    room = typeof id === "string" ? await Room.findOne({ roomId: id }).lean() : null;
  } catch (err) {
    logger.error({ err }, "Delete room failed");
    return next(new HttpError("Could not delete the room.", 500));
  }
  if (!room) return next(new HttpError("Room not found.", 404));
  if (!myId || room.createdBy !== myId) {
    return next(new HttpError("Only the person who created this room can delete it.", 403));
  }

  try {
    await Room.deleteOne({ roomId: room.roomId });
  } catch (err) {
    logger.error({ err }, "Delete room failed");
    return next(new HttpError("Could not delete the room.", 500));
  }

  removeCustomRoom(room.roomId); // nobody can join or post from here on
  void roomsDeps.purgeRoom(room.roomId); // messages, files and read markers: best effort, after the response
  logger.info({ userId: myId, roomId: room.roomId }, "Room deleted");
  res.json({ message: "Room deleted." });
};

export { getRooms, createRoom, deleteRoom };
