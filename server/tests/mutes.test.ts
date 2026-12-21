import { describe, it, expect, vi, afterEach } from "vitest";
import RoomMute from "../src/models/room-mute.js";
import { getMutes, setMute } from "../src/controllers/mutes-controller.js";
import { isValidMuteRoomId, MAX_MUTES_PER_USER } from "../src/util/mutes.js";

afterEach(() => vi.restoreAllMocks());

const run = async (fn: any, req: any) => {
  const res: any = { body: undefined };
  res.json = (b: unknown) => { res.body = b; return res; };
  let err: any;
  await fn({ userData: { userId: "u1" }, body: {}, params: {}, ...req }, res, (e: unknown) => { err = e; });
  return { res, err };
};
const statusOf = (e: any) => e?.code ?? e?.statusCode;

describe("isValidMuteRoomId", () => {
  it.each(["general", "tech", "dm_a_b", "Room-1"])("accepts %s", (r) => expect(isValidMuteRoomId(r)).toBe(true));
  it.each(["", "a b", "x/y", "$ne", "a".repeat(101), 5, null, undefined])("rejects %s", (r) =>
    expect(isValidMuteRoomId(r)).toBe(false));
});

describe("getMutes", () => {
  it("returns the room ids of the signed-in user", async () => {
    const lean = vi.fn(async () => [{ room: "tech" }, { room: "dm_a_b" }]);
    const find = vi.spyOn(RoomMute, "find").mockReturnValue({ select: () => ({ lean }) } as any);
    const { res } = await run(getMutes, {});
    expect(find).toHaveBeenCalledWith({ userId: "u1" });
    expect(res.body).toEqual({ rooms: ["tech", "dm_a_b"] });
  });
  it("500 on a database error", async () => {
    vi.spyOn(RoomMute, "find").mockImplementation(() => { throw new Error("db"); });
    const { err } = await run(getMutes, {});
    expect(statusOf(err)).toBe(500);
  });
});

describe("setMute", () => {
  it("rejects a bad room id or body", async () => {
    expect(statusOf((await run(setMute, { params: { room: "a b" }, body: { muted: true } })).err)).toBe(422);
    expect(statusOf((await run(setMute, { params: { room: "tech" }, body: { muted: "yes" } })).err)).toBe(422);
    expect(statusOf((await run(setMute, { params: { room: "tech" }, body: {} })).err)).toBe(422);
  });
  it("unmuting deletes the mute and needs no room check", async () => {
    const del = vi.spyOn(RoomMute, "deleteOne").mockResolvedValue({} as any);
    const { res, err } = await run(setMute, { params: { room: "gone-room" }, body: { muted: false } });
    expect(err).toBeUndefined();
    expect(del).toHaveBeenCalledWith({ userId: "u1", room: "gone-room" });
    expect(res.body).toEqual({ room: "gone-room", muted: false });
  });
  it("muting a built-in room upserts it", async () => {
    vi.spyOn(RoomMute, "exists").mockResolvedValue(null as any);
    vi.spyOn(RoomMute, "countDocuments").mockResolvedValue(0 as any);
    const up = vi.spyOn(RoomMute, "updateOne").mockResolvedValue({} as any);
    const { res, err } = await run(setMute, { params: { room: "general" }, body: { muted: true } });
    expect(err).toBeUndefined();
    expect(up).toHaveBeenCalledWith({ userId: "u1", room: "general" }, { $setOnInsert: { userId: "u1", room: "general" } }, { upsert: true });
    expect(res.body).toEqual({ room: "general", muted: true });
  });
  it("muting twice does not write or count again", async () => {
    vi.spyOn(RoomMute, "exists").mockResolvedValue({ _id: 1 } as any);
    const count = vi.spyOn(RoomMute, "countDocuments");
    const up = vi.spyOn(RoomMute, "updateOne");
    const { err } = await run(setMute, { params: { room: "general" }, body: { muted: true } });
    expect(err).toBeUndefined();
    expect(count).not.toHaveBeenCalled();
    expect(up).not.toHaveBeenCalled();
  });
  it("404 when muting a room you cannot join (someone else's DM)", async () => {
    const up = vi.spyOn(RoomMute, "updateOne");
    const { err } = await run(setMute, { params: { room: "dm_x_y" }, body: { muted: true } });
    expect(statusOf(err)).toBe(404);
    expect(up).not.toHaveBeenCalled();
  });
  it("allows muting your own DM", async () => {
    vi.spyOn(RoomMute, "exists").mockResolvedValue(null as any);
    vi.spyOn(RoomMute, "countDocuments").mockResolvedValue(0 as any);
    const up = vi.spyOn(RoomMute, "updateOne").mockResolvedValue({} as any);
    const { err } = await run(setMute, { params: { room: "dm_u1_u2" }, body: { muted: true } });
    expect(err).toBeUndefined();
    expect(up).toHaveBeenCalled();
  });
  it("422 past the per-user cap", async () => {
    vi.spyOn(RoomMute, "exists").mockResolvedValue(null as any);
    vi.spyOn(RoomMute, "countDocuments").mockResolvedValue(MAX_MUTES_PER_USER as any);
    const up = vi.spyOn(RoomMute, "updateOne");
    const { err } = await run(setMute, { params: { room: "general" }, body: { muted: true } });
    expect(statusOf(err)).toBe(422);
    expect(up).not.toHaveBeenCalled();
  });
  it("500 on a database error", async () => {
    vi.spyOn(RoomMute, "deleteOne").mockRejectedValue(new Error("db"));
    const { err } = await run(setMute, { params: { room: "general" }, body: { muted: false } });
    expect(statusOf(err)).toBe(500);
  });
});
