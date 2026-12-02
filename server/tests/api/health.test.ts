import { describe, it, expect, afterEach } from "vitest";
import request from "supertest";

const { default: app } = await import("../../src/app.js");

const original = process.env.RENDER_GIT_COMMIT;
afterEach(() => {
  if (original === undefined) delete process.env.RENDER_GIT_COMMIT;
  else process.env.RENDER_GIT_COMMIT = original;
});

describe("GET /api/health", () => {
  it("responds 200 without any authentication", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it("reports the commit the server was built from (what CI waits for)", async () => {
    process.env.RENDER_GIT_COMMIT = "abc123def456";
    const res = await request(app).get("/api/health");
    expect(res.body.commit).toBe("abc123def456");
  });

  it("reports commit: null when the platform doesn't provide one (local dev)", async () => {
    delete process.env.RENDER_GIT_COMMIT;
    const res = await request(app).get("/api/health");
    expect(res.body.commit).toBeNull();
  });

  it("is never cached, so a poll can't see a stale commit", async () => {
    const res = await request(app).get("/api/health");
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("exposes nothing but ok and commit", async () => {
    const res = await request(app).get("/api/health");
    expect(Object.keys(res.body).sort()).toEqual(["commit", "ok"]);
  });
});
