import { describe, it, expect } from "vitest";
import { parseSearchQuery, buildUserSearchFilter, MAX_SEARCH_QUERY } from "../../src/util/user-search";

describe("parseSearchQuery", () => {
  it("trims a string", () => {
    expect(parseSearchQuery("  leo  ")).toBe("leo");
  });

  it("caps the length", () => {
    expect(parseSearchQuery("a".repeat(200))).toHaveLength(MAX_SEARCH_QUERY);
  });

  it("ignores arrays, objects and missing values", () => {
    expect(parseSearchQuery(["a"])).toBe("");
    expect(parseSearchQuery({ a: 1 })).toBe("");
    expect(parseSearchQuery(undefined)).toBe("");
  });
});

describe("buildUserSearchFilter", () => {
  const re = (text: string) => ({ $regex: text, $options: "i" });

  it("default: first name, last name or email, never yourself", () => {
    expect(buildUserSearchFilter("leo", "me")).toEqual({
      _id: { $ne: "me" },
      $or: [{ firstName: re("leo") }, { lastName: re("leo") }, { email: re("leo") }],
    });
  });

  it("nameOnly: never searches email", () => {
    const f = buildUserSearchFilter("leo", "me", true);
    expect(JSON.stringify(f)).not.toContain("email");
    expect(f._id).toEqual({ $ne: "me" });
  });

  it("nameOnly: every word must match a first or last name", () => {
    const f = buildUserSearchFilter("Leobert Ca", "me", true) as { $and: unknown[] };
    expect(f.$and).toEqual([
      { $or: [{ firstName: re("Leobert") }, { lastName: re("Leobert") }] },
      { $or: [{ firstName: re("Ca") }, { lastName: re("Ca") }] },
    ]);
  });

  it("nameOnly: collapses extra spaces and keeps at most 3 words", () => {
    const f = buildUserSearchFilter("a   b c d e", "me", true) as { $and: unknown[] };
    expect(f.$and).toHaveLength(3);
  });

  it("matches text as plain text, never as a regular expression", () => {
    const f = buildUserSearchFilter(".*", "me", true) as { $and: { $or: { firstName: { $regex: string } }[] }[] };
    expect(f.$and[0].$or[0].firstName.$regex).toBe("\\.\\*");
    const d = buildUserSearchFilter("(a+)+$", "me") as { $or: { firstName: { $regex: string } }[] };
    expect(d.$or[0].firstName.$regex).toBe("\\(a\\+\\)\\+\\$");
  });

  it("works without a signed-in id", () => {
    expect(buildUserSearchFilter("leo", undefined)._id).toEqual({ $ne: undefined });
  });
});
