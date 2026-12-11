import { describe, it, expect } from "vitest";
import { splitHighlight, snippetAround } from "../../src/utils/highlight";

describe("splitHighlight", () => {
  it("flags matches case-insensitively and keeps the original casing", () => {
    expect(splitHighlight("Hello hello", "HEL")).toEqual([
      { text: "Hel", match: true }, { text: "lo ", match: false },
      { text: "hel", match: true }, { text: "lo", match: false },
    ]);
  });
  it("treats the query literally", () => {
    expect(splitHighlight("a.b axb", ".")).toEqual([
      { text: "a", match: false }, { text: ".", match: true }, { text: "b axb", match: false },
    ]);
    expect(() => splitHighlight("x", "(")).not.toThrow();
  });
  it("returns the whole text when nothing matches, and [] for empty text", () => {
    expect(splitHighlight("abc", "zz")).toEqual([{ text: "abc", match: false }]);
    expect(splitHighlight("", "zz")).toEqual([]);
    expect(splitHighlight("abc", "  ")).toEqual([{ text: "abc", match: false }]);
  });
});

describe("snippetAround", () => {
  it("returns short text whole", () => {
    expect(snippetAround("short", "sh")).toBe("short");
  });
  it("windows long text around the first hit with ellipses", () => {
    const text = "a".repeat(100) + "NEEDLE" + "b".repeat(100);
    const s = snippetAround(text, "needle");
    expect(s.toLowerCase()).toContain("needle");
    expect(s.startsWith("…")).toBe(true);
    expect(s.endsWith("…")).toBe(true);
    expect(s.length).toBeLessThanOrEqual(92);
  });
  it("shows the start when the hit is near the beginning", () => {
    const s = snippetAround("needle" + "b".repeat(200), "needle");
    expect(s.startsWith("needle")).toBe(true);
    expect(s.startsWith("…")).toBe(false);
  });
});
