import mongoose, { Schema, Model } from "mongoose";

// One document per (user, room) the user has muted. Muting is per person and
// saved on the server, so it follows them to every device and also stops push
// notifications. A room is a built-in one, a custom one, or a DM id.
export interface IRoomMute {
  userId: string;
  room: string;
}

const schema = new Schema<IRoomMute>({
  userId: { type: String, required: true },
  room: { type: String, required: true, maxlength: 100 },
});
schema.index({ userId: 1, room: 1 }, { unique: true });
schema.index({ room: 1 }); // room delete cleanup, and "who muted this room" for push

const RoomMute: Model<IRoomMute> = mongoose.model("RoomMute", schema);
export default RoomMute;
