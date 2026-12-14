// Custom (user-created) rooms. The three built-in rooms are PUBLIC_ROOMS; every
// other open room is created by a user and stored in the "rooms" collection.
// canJoinRoom() in state.ts is synchronous, so the room ids are also kept in
// this in-memory set: loaded once at startup (models/room.ts) and updated when
// a room is created or deleted. No database lookup per message or JOIN.
//
// Single server instance assumed. With several instances, each would need to
// reload this set (or the check would need to become a database lookup).
import { PUBLIC_ROOMS } from "./read-state.js";

export const ROOM_NAME_MIN = 2;
export const ROOM_NAME_MAX = 24;
export const MAX_CUSTOM_ROOMS = 50; // whole app
export const MAX_ROOMS_PER_USER = 5;

// "dm" is reserved because DM room ids start with "dm_" (underscores can't
// appear in a custom id, so the two can never collide anyway).
const RESERVED = new Set<string>([...PUBLIC_ROOMS, "dm"]);

export type ParsedRoomName = { id: string } | { error: string };

// "  My Room!! " is rejected, "My  Room" becomes "my-room". Letters, numbers and
// single hyphens only, so the id is safe in URLs, regexes and room ids.
export function parseRoomName(raw: unknown): ParsedRoomName {
  if (typeof raw !== "string") return { error: "Give the room a name." };
  const id = raw.trim().toLowerCase().replace(/\s+/g, "-").replace(/-+/g, "-");
  if (id.length < ROOM_NAME_MIN || id.length > ROOM_NAME_MAX) {
    return { error: `Room names must be ${ROOM_NAME_MIN}-${ROOM_NAME_MAX} characters.` };
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) {
    return { error: "Use only letters, numbers and hyphens." };
  }
  if (RESERVED.has(id)) return { error: "That name is reserved." };
  return { id };
}

const custom = new Set<string>();

export const setCustomRooms = (ids: string[]) => {
  custom.clear();
  ids.forEach((id) => custom.add(id));
};
export const addCustomRoom = (id: string) => void custom.add(id);
export const removeCustomRoom = (id: string) => void custom.delete(id);
export const isCustomRoom = (id: string) => custom.has(id);

// Every open room: the built-in ones plus the custom ones.
export const getAllRoomIds = (): string[] => [...PUBLIC_ROOMS, ...custom];
