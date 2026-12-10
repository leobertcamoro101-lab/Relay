import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { it, expect } from "vitest";

// The dark palette is written twice (explicit choice, and "device prefers dark").
// If someone edits one and forgets the other, dark mode silently differs
// depending on how you got there. Keep them identical.
const css = readFileSync(resolve(__dirname, "../src/index.css"), "utf8");

function vars(block: string) {
  return Object.fromEntries([...block.matchAll(/(--color-relay-[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

it("keeps the two dark palettes identical", () => {
  const explicit = css.match(/:root\[data-theme="dark"\]\s*\{([^}]*)\}/)![1];
  const media = css.match(/prefers-color-scheme: dark\)\s*\{[^{]*\{([^}]*)\}/)![1];
  expect(vars(media)).toEqual(vars(explicit));
  expect(Object.keys(vars(explicit)).length).toBeGreaterThan(8);
});

it("only overrides tokens that exist in the light theme", () => {
  const theme = css.match(/@theme\s*\{([^}]*)\}/)![1];
  const light = vars(theme);
  const dark = vars(css.match(/:root\[data-theme="dark"\]\s*\{([^}]*)\}/)![1]);
  for (const k of Object.keys(dark)) expect(light).toHaveProperty(k);
});
