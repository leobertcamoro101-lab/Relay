import { describe, it, expect } from "vitest";
import { buildReaders, displayName, MAX_READERS } from "../../src/util/receipts.js";

const d = (ms: number) => new Date(ms);
const names = { a: "Alan", b: "Bea", c: "Cy" };

describe("buildReaders", () => {
  it("uses saved markers for people who are not here", () => {
    const r = buildReaders({ marks: [{ userId: "a", lastReadAt: d(500) }], present: [], names });
    expect(r).toEqual([{ userId: "a", username: "Alan", at: 500, live: false }]);
  });
  it("marks a visible person live", () => {
    const r = buildReaders({ marks: [{ userId: "a", lastReadAt: d(100) }], present: [{ userId: "a", visible: true }], names });
    expect(r[0]).toMatchObject({ userId: "a", live: true, at: 100 });
  });
  it("a hidden tab has read up to when it was hidden", () => {
    const r = buildReaders({ marks: [{ userId: "a", lastReadAt: d(100) }], present: [{ userId: "a", visible: false, hiddenAt: 900 }], names });
    expect(r[0]).toMatchObject({ live: false, at: 900 });
  });
  it("a tab that joined hidden does not move the marker (hiddenAt 0)", () => {
    const r = buildReaders({ marks: [{ userId: "a", lastReadAt: d(100) }], present: [{ userId: "a", visible: false, hiddenAt: 0 }], names });
    expect(r[0]).toMatchObject({ live: false, at: 100 });
  });
  it("two tabs count once, live if any is visible", () => {
    const r = buildReaders({
      marks: [],
      present: [{ userId: "a", visible: false, hiddenAt: 300 }, { userId: "a", visible: true }],
      names,
    });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ live: true, at: 300 });
  });
  it("someone present with no marker has read nothing yet (at 0)", () => {
    const r = buildReaders({ marks: [], present: [{ userId: "b", visible: false }], names });
    expect(r[0]).toMatchObject({ userId: "b", at: 0, live: false });
  });
  it("leaves out people with no known name", () => {
    const r = buildReaders({ marks: [{ userId: "zzz", lastReadAt: d(1) }], present: [], names });
    expect(r).toEqual([]);
  });
  it("lists live people first, then newest read", () => {
    const r = buildReaders({
      marks: [{ userId: "a", lastReadAt: d(100) }, { userId: "b", lastReadAt: d(900) }, { userId: "c", lastReadAt: d(50) }],
      present: [{ userId: "c", visible: true }],
      names,
    });
    expect(r.map((x) => x.userId)).toEqual(["c", "b", "a"]);
  });
  it("caps the list", () => {
    const marks = Array.from({ length: MAX_READERS + 20 }, (_, i) => ({ userId: `u${i}`, lastReadAt: d(i) }));
    const nm = Object.fromEntries(marks.map((m) => [m.userId, m.userId]));
    expect(buildReaders({ marks, present: [], names: nm })).toHaveLength(MAX_READERS);
  });
});

describe("buildReaders: people who turned receipts off", () => {
  const at = (n: number) => new Date(n);
  const names = { a: "Ann", b: "Bob", c: "Cy" };

  it("leaves out anyone in hide, whether they have a saved mark or are in the room", () => {
    const readers = buildReaders({
      marks: [{ userId: "a", lastReadAt: at(100) }, { userId: "b", lastReadAt: at(200) }],
      present: [{ userId: "c", visible: true }],
      names,
      hide: new Set(["b", "c"]),
    });
    expect(readers.map((r) => r.userId)).toEqual(["a"]);
  });

  it("shows everyone when hide is empty or missing", () => {
    const base = { marks: [{ userId: "a", lastReadAt: at(100) }], present: [], names };
    expect(buildReaders({ ...base, hide: new Set() })).toHaveLength(1);
    expect(buildReaders(base)).toHaveLength(1);
  });
});

describe("displayName", () => {
  it("uses name when present", () => expect(displayName({ name: "Leobert Camoro" })).toBe("Leobert Camoro"));
  it("falls back to first + last (name is a virtual that lean() drops)", () =>
    expect(displayName({ firstName: "Leobert", lastName: "Camoro" })).toBe("Leobert Camoro"));
  it("never produces the text 'undefined'", () => {
    expect(displayName({})).toBe("");
    expect(displayName({ firstName: "Leo" })).toBe("Leo");
  });
  it("caps at 20 characters like connection names", () =>
    expect(displayName({ name: "x".repeat(40) })).toHaveLength(20));
});
