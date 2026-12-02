import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../src/config/cloudinary.js", () => ({ default: { uploader: { destroy: vi.fn() } } }));
vi.mock("../../src/models/messages.js", () => ({ default: { exists: vi.fn() } }));
vi.mock("../../src/util/logger.js", () => ({ default: { error: vi.fn() } }));

import { sanitizeAttachment, sanitizeDimension } from "../../src/util/attachment.js";

const url = "https://res.cloudinary.com/democloud/image/upload/v1700/relay/attachments/abc.png";
const base = { url, name: "photo.png", type: "image/png", size: 1024 };

beforeEach(() => {
  delete process.env.CLOUDINARY_CLOUD_NAME;
});

describe("sanitizeDimension", () => {
  it("accepts whole numbers from 1 to 20000", () => {
    expect(sanitizeDimension(1)).toBe(1);
    expect(sanitizeDimension(4032)).toBe(4032);
    expect(sanitizeDimension(20000)).toBe(20000);
  });

  it.each([0, -5, 20001, 1.5, NaN, Infinity, "800", null, undefined, {}])("rejects %j", (value) => {
    expect(sanitizeDimension(value)).toBeUndefined();
  });
});

describe("sanitizeAttachment", () => {
  it("passes a valid attachment through without dimensions (documents, older clients)", () => {
    expect(sanitizeAttachment(base)).toEqual(base);
  });

  it("keeps width and height when both are valid", () => {
    expect(sanitizeAttachment({ ...base, width: 800, height: 600 })).toEqual({ ...base, width: 800, height: 600 });
  });

  it("drops the dimensions, but keeps the attachment, when only one is given", () => {
    expect(sanitizeAttachment({ ...base, width: 800 })).toEqual(base);
    expect(sanitizeAttachment({ ...base, height: 600 })).toEqual(base);
  });

  it("drops the dimensions when either is out of range or not an integer", () => {
    expect(sanitizeAttachment({ ...base, width: 800, height: 99999 })).toEqual(base);
    expect(sanitizeAttachment({ ...base, width: 0, height: 600 })).toEqual(base);
    expect(sanitizeAttachment({ ...base, width: 8.5, height: 600 })).toEqual(base);
    expect(sanitizeAttachment({ ...base, width: "800", height: "600" })).toEqual(base);
  });

  it("does not let extra fields through", () => {
    const result = sanitizeAttachment({ ...base, width: 800, height: 600, evil: "<script>" });
    expect(result).toEqual({ ...base, width: 800, height: 600 });
    expect(result).not.toHaveProperty("evil");
  });

  it("still rejects a url that isn't from our Cloudinary attachments folder", () => {
    expect(sanitizeAttachment({ ...base, url: "https://evil.com/x.png" })).toBeUndefined();
    expect(sanitizeAttachment({ ...base, url: "javascript:alert(1)" })).toBeUndefined();
  });

  it("still rejects malformed input", () => {
    expect(sanitizeAttachment(null)).toBeUndefined();
    expect(sanitizeAttachment("nope")).toBeUndefined();
    expect(sanitizeAttachment({ ...base, name: "" })).toBeUndefined();
    expect(sanitizeAttachment({ ...base, size: -1 })).toBeUndefined();
    expect(sanitizeAttachment({ ...base, type: undefined })).toBeUndefined();
  });

  it("truncates an over-long name to 255 characters", () => {
    expect(sanitizeAttachment({ ...base, name: "a".repeat(300) })?.name).toHaveLength(255);
  });
});
