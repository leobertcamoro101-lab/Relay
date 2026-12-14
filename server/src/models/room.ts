import mongoose, { Schema, Model } from "mongoose";
import { setCustomRooms } from "../util/rooms.js";

// A user-created, open room. The id is the slug ("my-room"); messages and read
// markers refer to it by that string, exactly like the built-in rooms.
export interface IRoom {
  roomId: string;
  createdBy: string; // user id of the creator, the only one who may delete it
  createdAt: Date;
}

const roomSchema = new Schema<IRoom>(
  {
    roomId: { type: String, required: true, unique: true, maxlength: 24 },
    createdBy: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
roomSchema.index({ createdBy: 1 });

const Room: Model<IRoom> = mongoose.model("Room", roomSchema);

// Called once at startup, after the database is connected.
export async function loadCustomRooms(): Promise<void> {
  const rooms = await Room.find({}).select("roomId").lean();
  setCustomRooms(rooms.map((r) => r.roomId));
}

export default Room;
