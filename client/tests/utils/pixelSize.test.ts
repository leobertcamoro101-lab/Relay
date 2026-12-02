import { describe, it, expect } from "vitest";
import { pixelSize } from "../../src/utils/attachments";

describe("pixelSize", () => {
  it("returns both numbers when valid", () => {
    expect(pixelSize({ width: 800, height: 600 })).toEqual({ width: 800, height: 600 });
  });
  it.each([
    [{}],
    [{ width: 800 }],
    [{ height: 600 }],
    [{ width: 0, height: 600 }],
    [{ width: -1, height: 600 }],
    [{ width: "800", height: "600" }],
    [{ width: null, height: undefined }],
  ])("returns {} for %j", (input) => {
    expect(pixelSize(input as never)).toEqual({});
  });
});
