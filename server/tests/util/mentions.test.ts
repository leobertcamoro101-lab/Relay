import { describe, it, expect } from "vitest";
import { sanitizeMentionIds, mentionsInText, MAX_MENTIONS } from "../../src/util/mentions.js";

const id = (n: number) => n.toString(16).padStart(24, "0");

describe("sanitizeMentionIds", () => {
  it("keeps valid ids once each", () => {
    expect(sanitizeMentionIds([id(1), id(2), id(1)], id(9))).toEqual([id(1), id(2)]);
  });
  it("drops yourself, junk and non-strings", () => {
    expect(sanitizeMentionIds([id(9), "nope", 5, null, { $ne: 1 }, id(3)], id(9))).toEqual([id(3)]);
  });
  it("returns [] for non-arrays", () => {
    expect(sanitizeMentionIds(undefined, id(9))).toEqual([]);
    expect(sanitizeMentionIds("abc", id(9))).toEqual([]);
  });
  it("caps the number", () => {
    const many = Array.from({ length: 20 }, (_, i) => id(i + 1));
    expect(sanitizeMentionIds(many, id(99))).toHaveLength(MAX_MENTIONS);
  });
});

describe("mentionsInText", () => {
  const alan = { userId: id(1), username: "Alan Elliott" };
  const bea = { userId: id(2), username: "Bea" };
  it("keeps only mentions whose @name is in the text", () => {
    expect(mentionsInText([alan, bea], "hi @Alan Elliott, ready?")).toEqual([alan]);
  });
  it("needs the @", () => expect(mentionsInText([alan], "Alan Elliott hi")).toEqual([]));
  it("is case sensitive", () => expect(mentionsInText([alan], "@alan elliott")).toEqual([]));
  it("ignores a candidate with no name", () => expect(mentionsInText([{ userId: id(3), username: "" }], "@ hi")).toEqual([]));
});
