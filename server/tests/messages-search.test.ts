import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Source files live next to app.ts / index.ts. If yours are under src/, change
// the three "../" import paths below to "../src/" — there is nothing else to
// edit: this test spies on the real Message.find instead of mocking by path.
import Message from "../src/models/messages.js";
import { searchMessages } from "../src/controllers/messages-controller.js";
import { escapeRegex, parseSearchQuery } from "../src/util/search.js";

let find: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  find = vi.spyOn(Message, "find");
});
afterEach(() => vi.restoreAllMocks());

const chain = (docs: unknown[]) => {
  const c: any = { sort: vi.fn(() => c), limit: vi.fn(() => c), lean: vi.fn(async () => docs) };
  return c;
};
const statusOf = (err: any) => err?.code ?? err?.statusCode ?? err?.status;
const run = async (query: Record<string, unknown>, userId: string | null = "u1") => {
  const res: any = { json: vi.fn() };
  const next = vi.fn();
  await searchMessages({ userData: userId ? { userId } : undefined, query } as any, res, next);
  return { res, next };
};

describe("search helpers", () => {
  it("escapes regex metacharacters", () => {
    expect(escapeRegex("a.b*c(d)[e]$^|\\+?{}")).toBe("a\\.b\\*c\\(d\\)\\[e\\]\\$\\^\\|\\\\\\+\\?\\{\\}");
    expect(new RegExp(escapeRegex("(a+)+$"), "i").test("x (a+)+$ y")).toBe(true);
  });
  it("accepts 2-100 chars, trimmed, strings only", () => {
    expect(parseSearchQuery("  hi ")).toBe("hi");
    expect(parseSearchQuery("a")).toBeNull();
    expect(parseSearchQuery(" a ")).toBeNull();
    expect(parseSearchQuery("x".repeat(101))).toBeNull();
    expect(parseSearchQuery(["ab", "cd"])).toBeNull();
    expect(parseSearchQuery(undefined)).toBeNull();
  });
});

describe("GET /messages/search controller", () => {
  it("returns newest-first matches in the history shape", async () => {
    const created = new Date("2026-01-02T03:04:05Z");
    const c = chain([{ _id: "m1", userId: "u2", username: "Zed", text: "Hello", createdAt: created, edited: false, attachment: undefined }]);
    find.mockReturnValue(c as any);
    const { res, next } = await run({ room: "general", q: "hel" });
    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({
      results: [{ type: "MESSAGE", id: "m1", userId: "u2", username: "Zed", text: "Hello", timestamp: created.getTime(), edited: false, attachment: undefined }],
    });
    const filter = find.mock.calls[0][0] as any;
    expect(filter.room).toBe("general");
    expect(filter.$or[0].text.test("HELLO")).toBe(true);
    expect(filter.$or[1]["attachment.name"].test("my-HELP.pdf")).toBe(true);
    expect(c.sort).toHaveBeenCalledWith({ createdAt: -1 });
    expect(c.limit).toHaveBeenCalledWith(20);
  });

  it("treats the query literally, not as a pattern", async () => {
    find.mockReturnValue(chain([]) as any);
    await run({ room: "general", q: ".*" });
    const re: RegExp = (find.mock.calls[0][0] as any).$or[0].text;
    expect(re.test("hello")).toBe(false);
    expect(re.test("a .* b")).toBe(true);
  });

  it("refuses a DM the user is not part of, without querying", async () => {
    const { next } = await run({ room: "dm_u2_u3", q: "secret" });
    expect(statusOf(next.mock.calls[0][0])).toBe(403);
    expect(find).not.toHaveBeenCalled();
  });

  it("allows a DM the user is part of", async () => {
    find.mockReturnValue(chain([]) as any);
    const { res, next } = await run({ room: "dm_u1_u2", q: "ok" });
    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ results: [] });
  });

  it("refuses unknown rooms", async () => {
    const { next } = await run({ room: "madeup", q: "ok" });
    expect(statusOf(next.mock.calls[0][0])).toBe(403);
    expect(find).not.toHaveBeenCalled();
  });

  it.each([
    [{ room: "general" }],
    [{ q: "ok" }],
    [{ room: "general", q: "a" }],
    [{ room: ["general", "tech"], q: "ok" }],
    [{ room: "general", q: { $ne: "x" } }],
  ])("rejects bad input %j with 422", async (query) => {
    const { next } = await run(query as any);
    expect(statusOf(next.mock.calls[0][0])).toBe(422);
    expect(find).not.toHaveBeenCalled();
  });

  it("422s with no user", async () => {
    const { next } = await run({ room: "general", q: "ok" }, null);
    expect(statusOf(next.mock.calls[0][0])).toBe(422);
  });

  it("500s when the database fails", async () => {
    find.mockReturnValue({ sort: () => ({ limit: () => ({ lean: async () => { throw new Error("db"); } }) }) } as any);
    const { next } = await run({ room: "general", q: "ok" });
    expect(statusOf(next.mock.calls[0][0])).toBe(500);
  });
});
