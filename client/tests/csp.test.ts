// The pre-paint theme script in index.html is inline, so the CSP in vercel.json
// must allow it by hash. If the script is edited (even whitespace) its hash
// changes and the browser silently blocks it, so this test catches the drift.
import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd(); // the client folder (where vercel.json and index.html live)
const html = readFileSync(resolve(root, "index.html"), "utf8");
const vercel = JSON.parse(readFileSync(resolve(root, "vercel.json"), "utf8"));
const csp: string = vercel.headers
  .flatMap((h: any) => h.headers)
  .find((h: any) => h.key === "Content-Security-Policy").value;
const directive = (name: string) =>
  csp.split(";").map((d) => d.trim()).find((d) => d.startsWith(name + " ")) ?? "";

describe("Content-Security-Policy", () => {
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

  it("has an inline script to protect (the theme script)", () => {
    expect(inline.length).toBeGreaterThan(0);
  });

  it.each(inline.map((s, i) => [i, s]))("allows inline script #%i by its sha256 hash", (_i, source) => {
    const hash = createHash("sha256").update(source as string).digest("base64");
    expect(directive("script-src")).toContain(`'sha256-${hash}'`);
  });

  it("does not fall back to 'unsafe-inline' for scripts", () => {
    expect(directive("script-src")).not.toContain("unsafe-inline");
  });

  it("allows blob: images (the preview of an image before it is sent)", () => {
    expect(directive("img-src")).toContain("blob:");
  });
});
