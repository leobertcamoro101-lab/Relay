import { describe, it, expect } from "vitest";
import { parseReaders, seenByNames, formatSeen, type Reader } from "../../src/utils/receipts";

const r = (userId: string, username: string, at: number, live = false): Reader => ({ userId, username, at, live });

describe("parseReaders", () => {
  it("keeps valid entries and drops malformed ones", () => {
    expect(
      parseReaders([
        { userId: "a", username: "Alan", at: 5, live: true },
        { userId: "b", username: "Bea", at: 7 },
        { userId: 3, username: "x", at: 1 },
        { userId: "c", username: "Cy" },
        null,
        "nope",
      ]),
    ).toEqual([r("a", "Alan", 5, true), r("b", "Bea", 7, false)]);
  });
  it("returns [] for non-arrays", () => {
    expect(parseReaders(undefined)).toEqual([]);
    expect(parseReaders({})).toEqual([]);
  });
});

describe("seenByNames", () => {
  const readers = [r("me", "Me", 999, true), r("a", "Alan", 100), r("b", "Bea", 50), r("c", "Cy", 0, true)];
  it("includes people who read at or after the message, or are live", () => {
    expect(seenByNames(readers, 100, "me")).toEqual(["Alan", "Cy"]);
  });
  it("never includes yourself", () => {
    expect(seenByNames(readers, 1, "me")).not.toContain("Me");
  });
  it("is empty when nobody has seen it", () => {
    expect(seenByNames([r("b", "Bea", 50)], 100, "me")).toEqual([]);
  });
});

describe("formatSeen", () => {
  it("is empty for nobody", () => expect(formatSeen([])).toBe(""));
  it("names one or two people", () => {
    expect(formatSeen(["Alan"])).toBe("Seen by Alan");
    expect(formatSeen(["Alan", "Bea"])).toBe("Seen by Alan, Bea");
  });
  it("counts the rest", () => expect(formatSeen(["Alan", "Bea", "Cy", "Di"])).toBe("Seen by Alan, Bea +2"));
});
