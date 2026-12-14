// Same rules as the server (util/rooms.ts): the server has the final say, this
// just gives instant feedback and shows what the room will be called.
export const ROOM_NAME_MIN = 2;
export const ROOM_NAME_MAX = 24;
export const BUILT_IN_ROOMS = ["general", "tech", "random"];

export type RoomNameResult = { id: string } | { error: string };

export function parseRoomName(raw: string): RoomNameResult {
  const id = raw.trim().toLowerCase().replace(/\s+/g, "-").replace(/-+/g, "-");
  if (id.length < ROOM_NAME_MIN || id.length > ROOM_NAME_MAX) {
    return { error: `Use ${ROOM_NAME_MIN}-${ROOM_NAME_MAX} characters.` };
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) return { error: "Use only letters, numbers and hyphens." };
  if (BUILT_IN_ROOMS.includes(id) || id === "dm") return { error: "That name is reserved." };
  return { id };
}
