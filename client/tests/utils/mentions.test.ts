import { describe, it, expect } from "vitest";
import { activeMentionQuery, matchPeople, insertMention, mentionIdsInText, splitMentions, mergePeople } from "../../src/utils/mentions";

describe("activeMentionQuery", () => {
  it("finds the @query before the caret", () => {
    expect(activeMentionQuery("hi @Al", 6)).toEqual({ start: 3, query: "Al" });
    expect(activeMentionQuery("@", 1)).toEqual({ start: 0, query: "" });
  });
  it("allows a space inside a name", () => {
    expect(activeMentionQuery("hi @Alan El", 11)).toEqual({ start: 3, query: "Alan El" });
  });
  it("needs the @ to start a word (not an email)", () => {
    expect(activeMentionQuery("mail me@x", 9)).toBeNull();
  });
  it("is null with no @, a second @, or a very long query", () => {
    expect(activeMentionQuery("hello", 5)).toBeNull();
    expect(activeMentionQuery("@a @b", 5)).toEqual({ start: 3, query: "b" });
    expect(activeMentionQuery("@" + "x".repeat(30), 31)).toBeNull();
  });
  it("only looks before the caret", () => {
    expect(activeMentionQuery("@Al hello", 3)).toEqual({ start: 0, query: "Al" });
  });
});

describe("matchPeople", () => {
  const people = [
    { id: "1", username: "Alan Elliott" },
    { id: "2", username: "Bea Alvarez" },
    { id: "3", username: "Cy Cole" },
  ];
  it("lists everyone for an empty query", () => expect(matchPeople(people, "")).toHaveLength(3));
  it("matches the start of the name or of any word, starts-with first", () => {
    expect(matchPeople(people, "al").map((p) => p.id)).toEqual(["1", "2"]);
    expect(matchPeople(people, "elli").map((p) => p.id)).toEqual(["1"]);
  });
  it("is case-insensitive and can match nobody", () => {
    expect(matchPeople(people, "CY").map((p) => p.id)).toEqual(["3"]);
    expect(matchPeople(people, "zzz")).toEqual([]);
  });
  it("a trailing space after a complete name ends the list, but a partial name keeps it", () => {
    expect(matchPeople(people, "Cy Cole ")).toEqual([]);
    expect(matchPeople(people, "Alan ").map((p) => p.id)).toEqual(["1"]);
  });
  it("respects the limit", () => expect(matchPeople(people, "", 2)).toHaveLength(2));
});

describe("insertMention", () => {
  it("replaces the @query with the name and a space", () => {
    expect(insertMention("hi @Al there", 3, 6, "Alan Elliott")).toEqual({ text: "hi @Alan Elliott  there", caret: 17 });
  });
});

describe("mentionIdsInText", () => {
  const picked = new Map([["1", "Alan Elliott"], ["2", "Bea"]]);
  it("keeps picked people whose @name is still there", () => {
    expect(mentionIdsInText("hi @Alan Elliott", picked)).toEqual(["1"]);
  });
  it("drops people whose name was deleted", () => expect(mentionIdsInText("hi", picked)).toEqual([]));
});

describe("splitMentions", () => {
  const m = [{ userId: "1", username: "Alan Elliott" }, { userId: "2", username: "Alan" }];
  it("returns the text as is without mentions", () => {
    expect(splitMentions("hello", undefined)).toEqual([{ text: "hello" }]);
    expect(splitMentions("hello", [])).toEqual([{ text: "hello" }]);
  });
  it("splits out @names, longest name first", () => {
    expect(splitMentions("hey @Alan Elliott, hi @Alan!", m)).toEqual([
      { text: "hey " },
      { text: "@Alan Elliott", mention: m[0] },
      { text: ", hi " },
      { text: "@Alan", mention: m[1] },
      { text: "!" },
    ]);
  });
  it("leaves an @ that is not a mention alone", () => {
    expect(splitMentions("a@b and @Zed", m)).toEqual([{ text: "a@b and @Zed" }]);
  });
  it("handles text that is only a mention", () => {
    expect(splitMentions("@Alan", m)).toEqual([{ text: "@Alan", mention: m[1] }]);
  });
});

describe("mergePeople", () => {
  const p = (id: string) => ({ id, username: `User ${id}` });
  it("puts known people first, then found people", () => {
    expect(mergePeople([p("a")], [p("b"), p("c")]).map((x) => x.id)).toEqual(["a", "b", "c"]);
  });
  it("lists each person once", () => {
    expect(mergePeople([p("a"), p("b")], [p("b"), p("c")]).map((x) => x.id)).toEqual(["a", "b", "c"]);
  });
  it("stops at the limit", () => {
    const many = ["a", "b", "c", "d", "e", "f", "g"].map(p);
    expect(mergePeople(many.slice(0, 3), many.slice(3))).toHaveLength(5);
    expect(mergePeople(many, [], 2)).toHaveLength(2);
  });
  it("handles empty lists", () => {
    expect(mergePeople([], [])).toEqual([]);
  });
});
