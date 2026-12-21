// Per-room mute: the limits and the check on a room id from the client.
export const MAX_MUTES_PER_USER = 200;

const ROOM_ID = /^[A-Za-z0-9_-]{1,100}$/;

export function isValidMuteRoomId(room: unknown): room is string {
  return typeof room === "string" && ROOM_ID.test(room);
}
