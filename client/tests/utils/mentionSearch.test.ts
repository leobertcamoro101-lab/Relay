import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fetchMentionPeople } from "../../src/utils/mentionSearch";

const ok = (body: unknown) => ({ ok: true, json: async () => body }) as Response;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubEnv("VITE_BACKEND_URL", "http://api.test");
  fetchMock = vi.fn(async () => ok({ users: [{ id: "u1", firstName: "Leobert", lastName: "Camoro", image: "x" }] }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("fetchMentionPeople", () => {
  it("asks for names only, with the token and an encoded query", async () => {
    await fetchMentionPeople("tok", "Leo Ca");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/users?scope=name&q=Leo%20Ca");
    expect(init.headers).toEqual({ Authorization: "Bearer tok" });
  });

  it("turns users into people named first + last", async () => {
    expect(await fetchMentionPeople("tok", "leo")).toEqual([{ id: "u1", username: "Leobert Camoro" }]);
  });

  it("keeps the name to 20 characters, like the server", async () => {
    fetchMock.mockResolvedValue(ok({ users: [{ id: "u2", firstName: "Maximilian-Alexander", lastName: "Fitzgerald" }] }));
    const [p] = await fetchMentionPeople("tok", "max");
    expect(p.username).toHaveLength(20);
  });

  it("skips users without an id or a name", async () => {
    fetchMock.mockResolvedValue(
      ok({ users: [{ firstName: "No", lastName: "Id" }, { id: "u3", firstName: " ", lastName: "" }, { id: "u4", firstName: "Ok", lastName: "" }] }),
    );
    expect(await fetchMentionPeople("tok", "x")).toEqual([{ id: "u4", username: "Ok" }]);
  });

  it("returns nothing without a token or a query, and does not call the server", async () => {
    expect(await fetchMentionPeople(null, "leo")).toEqual([]);
    expect(await fetchMentionPeople("tok", "   ")).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns nothing on a server error or an odd answer", async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({}) } as Response);
    expect(await fetchMentionPeople("tok", "leo")).toEqual([]);
    fetchMock.mockResolvedValue(ok({ users: "nope" }));
    expect(await fetchMentionPeople("tok", "leo")).toEqual([]);
  });
});
