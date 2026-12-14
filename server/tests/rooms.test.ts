import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Source files live next to app.ts / index.ts. If yours are under src/, change
// the "../" import paths below to "../src/". Nothing is mocked by path: the
// tests spy on the real model methods, so there is nothing else to edit.
import Room from "../src/models/room.js";
import Message from "../src/models/messages.js";
import ReadState from "../src/models/read-state.js";
import { canJoinRoom } from "../src/state.js";
import { getRooms, createRoom, deleteRoom, roomsDeps } from "../src/controllers/rooms-controller.js";
import { purgeRoom } from "../src/util/room-purge.js";
import {
  parseRoomName, setCustomRooms, addCustomRoom, removeCustomRoom, isCustomRoom, getAllRoomIds,
  MAX_CUSTOM_ROOMS, MAX_ROOMS_PER_USER,
} from "../src/util/rooms.js";

const statusOf = (err: any) => err?.code ?? err?.statusCode ?? err?.status;

beforeEach(() => setCustomRooms([]));
afterEach(() => vi.restoreAllMocks());

describe("parseRoomName", () => {
  it.each([
    ["Dev Talk", "dev-talk"],
    ["  my   room ", "my-room"],
    ["Room-2", "room-2"],
    ["ab", "ab"],
  ])("%j -> %j", (input, id) => expect(parseRoomName(input)).toEqual({ id }));

  it.each([
    [undefined], [42], [["a"]], [""], ["a"], ["x".repeat(25)], ["bad name!"], ["under_score"],
    ["-lead"], ["trail-"], ["emoji🙂"], ["general"], ["TECH"], ["random"], ["dm"],
  ])("rejects %j", (input) => expect(parseRoomName(input)).toHaveProperty("error"));

  it("accepts exactly 24 characters", () => {
    expect(parseRoomName("x".repeat(24))).toEqual({ id: "x".repeat(24) });
  });
});

describe("room registry and access", () => {
  it("tracks added and removed custom rooms", () => {
    addCustomRoom("my-room");
    expect(isCustomRoom("my-room")).toBe(true);
    expect(getAllRoomIds()).toEqual(expect.arrayContaining(["general", "tech", "random", "my-room"]));
    removeCustomRoom("my-room");
    expect(isCustomRoom("my-room")).toBe(false);
  });

  it("canJoinRoom allows a custom room only while it exists", () => {
    expect(canJoinRoom("my-room", "u1")).toBe(false);
    addCustomRoom("my-room");
    expect(canJoinRoom("my-room", "u1")).toBe(true);
    removeCustomRoom("my-room");
    expect(canJoinRoom("my-room", "u1")).toBe(false);
  });

  it("still allows built-in rooms and keeps DM rules", () => {
    expect(canJoinRoom("general", "u1")).toBe(true);
    expect(canJoinRoom("dm_u1_u2", "u1")).toBe(true);
    expect(canJoinRoom("dm_u2_u3", "u1")).toBe(false);
  });
});

const call = async (fn: any, req: Record<string, unknown>) => {
  const res: any = { json: vi.fn(), status: vi.fn(() => res) };
  const next = vi.fn();
  await fn(req, res, next);
  return { res, next };
};
const lean = (v: unknown) => ({ sort: () => ({ lean: async () => v }), lean: async () => v });

describe("GET /rooms", () => {
  it("lists custom rooms and marks the caller's own", async () => {
    vi.spyOn(Room, "find").mockReturnValue(lean([{ roomId: "a-room", createdBy: "u1" }, { roomId: "b-room", createdBy: "u2" }]) as any);
    const { res } = await call(getRooms, { userData: { userId: "u1" } });
    expect(res.json).toHaveBeenCalledWith({ rooms: [{ id: "a-room", mine: true }, { id: "b-room", mine: false }] });
  });
  it("500s when the database fails", async () => {
    vi.spyOn(Room, "find").mockImplementation(() => { throw new Error("db"); });
    const { next } = await call(getRooms, { userData: { userId: "u1" } });
    expect(statusOf(next.mock.calls[0][0])).toBe(500);
  });
});

describe("POST /rooms", () => {
  const body = (name: unknown) => ({ userData: { userId: "u1" }, body: { name } });
  const counts = (total: number, mine: number) =>
    vi.spyOn(Room, "countDocuments").mockImplementation(((f: any) => Promise.resolve(f?.createdBy ? mine : total)) as any);

  it("creates the room, registers it and returns 201", async () => {
    counts(0, 0);
    const create = vi.spyOn(Room, "create").mockResolvedValue({} as any);
    const { res, next } = await call(createRoom, body("Dev Talk"));
    expect(next).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledWith({ roomId: "dev-talk", createdBy: "u1" });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ room: { id: "dev-talk", mine: true } });
    expect(isCustomRoom("dev-talk")).toBe(true);
  });

  it.each([[undefined], ["a"], ["bad name!"], ["general"]])("422s a bad name %j without touching the database", async (name) => {
    const create = vi.spyOn(Room, "create");
    const { next } = await call(createRoom, body(name));
    expect(statusOf(next.mock.calls[0][0])).toBe(422);
    expect(create).not.toHaveBeenCalled();
  });

  it("422s with no user", async () => {
    const { next } = await call(createRoom, { body: { name: "okay" } });
    expect(statusOf(next.mock.calls[0][0])).toBe(422);
  });

  it("409s a duplicate name and does not register it", async () => {
    counts(1, 0);
    vi.spyOn(Room, "create").mockRejectedValue(Object.assign(new Error("dup"), { code: 11000 }));
    const { next } = await call(createRoom, body("taken"));
    expect(statusOf(next.mock.calls[0][0])).toBe(409);
    expect(isCustomRoom("taken")).toBe(false);
  });

  it("enforces the per-user limit", async () => {
    counts(3, MAX_ROOMS_PER_USER);
    const create = vi.spyOn(Room, "create");
    const { next } = await call(createRoom, body("one-more"));
    expect(statusOf(next.mock.calls[0][0])).toBe(422);
    expect(create).not.toHaveBeenCalled();
  });

  it("enforces the overall limit", async () => {
    counts(MAX_CUSTOM_ROOMS, 0);
    const create = vi.spyOn(Room, "create");
    const { next } = await call(createRoom, body("one-more"));
    expect(statusOf(next.mock.calls[0][0])).toBe(422);
    expect(create).not.toHaveBeenCalled();
  });

  it("500s on an unexpected database error", async () => {
    counts(0, 0);
    vi.spyOn(Room, "create").mockRejectedValue(new Error("boom"));
    const { next } = await call(createRoom, body("fine"));
    expect(statusOf(next.mock.calls[0][0])).toBe(500);
  });
});

describe("DELETE /rooms/:id", () => {
  const req = (userId: string, id = "my-room") => ({ userData: { userId }, params: { id } });
  const found = (createdBy: string) => vi.spyOn(Room, "findOne").mockReturnValue(lean({ roomId: "my-room", createdBy }) as any);
  let purge: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    purge = vi.fn(async () => {});
    roomsDeps.purgeRoom = purge as any;
  });

  it("lets the creator delete: removes the room, un-registers it, purges its data", async () => {
    addCustomRoom("my-room");
    found("u1");
    const del = vi.spyOn(Room, "deleteOne").mockResolvedValue({} as any);
    const { res, next } = await call(deleteRoom, req("u1"));
    expect(next).not.toHaveBeenCalled();
    expect(del).toHaveBeenCalledWith({ roomId: "my-room" });
    expect(isCustomRoom("my-room")).toBe(false);
    expect(purge).toHaveBeenCalledWith("my-room");
    expect(res.json).toHaveBeenCalledWith({ message: "Room deleted." });
  });

  it("403s anyone else and changes nothing", async () => {
    addCustomRoom("my-room");
    found("u1");
    const del = vi.spyOn(Room, "deleteOne");
    const { next } = await call(deleteRoom, req("u2"));
    expect(statusOf(next.mock.calls[0][0])).toBe(403);
    expect(del).not.toHaveBeenCalled();
    expect(isCustomRoom("my-room")).toBe(true);
    expect(purge).not.toHaveBeenCalled();
  });

  it("404s an unknown room (including the built-in ones)", async () => {
    vi.spyOn(Room, "findOne").mockReturnValue(lean(null) as any);
    expect(statusOf((await call(deleteRoom, req("u1", "general"))).next.mock.calls[0][0])).toBe(404);
  });

  it("500s and keeps the room registered when the delete fails", async () => {
    addCustomRoom("my-room");
    found("u1");
    vi.spyOn(Room, "deleteOne").mockRejectedValue(new Error("db"));
    const { next } = await call(deleteRoom, req("u1"));
    expect(statusOf(next.mock.calls[0][0])).toBe(500);
    expect(isCustomRoom("my-room")).toBe(true);
  });
});

describe("purgeRoom", () => {
  const found = (...urls: string[]) =>
    vi.spyOn(Message, "find").mockReturnValue({ select: () => ({ lean: async () => urls.map((url) => ({ attachment: { url } })) }) } as any);

  it("deletes messages, read markers and every attached file", async () => {
    found("u1", "u2");
    const delMsgs = vi.spyOn(Message, "deleteMany").mockResolvedValue({} as any);
    const delReads = vi.spyOn(ReadState, "deleteMany").mockResolvedValue({} as any);
    const deleteFile = vi.fn(async () => {});
    await purgeRoom("my-room", deleteFile);
    expect(deleteFile.mock.calls.map((c: any[]) => c[0])).toEqual(["u1", "u2"]);
    expect(delMsgs).toHaveBeenCalledWith({ room: "my-room" });
    expect(delReads).toHaveBeenCalledWith({ room: "my-room" });
  });

  // Regression: the real deleteAttachmentFile skips a file while any message
  // still references it, so files must be deleted only after the messages.
  it("deletes the messages BEFORE their files", async () => {
    found("u1");
    const order: string[] = [];
    vi.spyOn(Message, "deleteMany").mockImplementation((async () => { order.push("messages"); return {}; }) as any);
    vi.spyOn(ReadState, "deleteMany").mockResolvedValue({} as any);
    await purgeRoom("my-room", async () => { order.push("file"); });
    expect(order).toEqual(["messages", "file"]);
  });

  it("works with a file helper that refuses while a message still references the file", async () => {
    found("u1");
    let stillReferenced = true;
    vi.spyOn(Message, "deleteMany").mockImplementation((async () => { stillReferenced = false; return {}; }) as any);
    vi.spyOn(ReadState, "deleteMany").mockResolvedValue({} as any);
    const destroyed: string[] = [];
    await purgeRoom("my-room", async (url?: string) => { if (!stillReferenced) destroyed.push(url!); });
    expect(destroyed).toEqual(["u1"]);
  });

  it("deletes a file shared by several messages only once", async () => {
    found("same", "same", "other");
    vi.spyOn(Message, "deleteMany").mockResolvedValue({} as any);
    vi.spyOn(ReadState, "deleteMany").mockResolvedValue({} as any);
    const deleteFile = vi.fn(async () => {});
    await purgeRoom("my-room", deleteFile);
    expect(deleteFile.mock.calls.map((c: any[]) => c[0])).toEqual(["same", "other"]);
  });

  it("carries on when one file fails to delete", async () => {
    found("u1", "u2");
    vi.spyOn(Message, "deleteMany").mockResolvedValue({} as any);
    vi.spyOn(ReadState, "deleteMany").mockResolvedValue({} as any);
    const seen: string[] = [];
    await purgeRoom("my-room", async (url?: string) => { seen.push(url!); if (url === "u1") throw new Error("cloudinary"); });
    expect(seen).toEqual(["u1", "u2"]);
  });

  it("never throws, even when the database fails", async () => {
    vi.spyOn(Message, "find").mockImplementation(() => { throw new Error("db"); });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(purgeRoom("my-room", vi.fn())).resolves.toBeUndefined();
  });
});
