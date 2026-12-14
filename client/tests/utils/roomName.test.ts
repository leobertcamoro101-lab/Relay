import { describe, it, expect } from "vitest";
import { parseRoomName } from "../../src/utils/roomName";

describe("parseRoomName (client mirror of the server rules)", () => {
  it.each([["Dev Talk", "dev-talk"], ["  my   room ", "my-room"], ["Room-2", "room-2"]])("%j -> %j", (input, id) =>
    expect(parseRoomName(input)).toEqual({ id }));

  it.each([[""], ["a"], ["x".repeat(25)], ["bad name!"], ["under_score"], ["-x-"], ["general"], ["Random"], ["dm"]])(
    "rejects %j", (input) => expect(parseRoomName(input)).toHaveProperty("error"));
});
