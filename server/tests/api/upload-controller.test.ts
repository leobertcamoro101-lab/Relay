import { describe, it, expect, vi } from "vitest";
import type { Request, Response } from "express";
import { uploadAttachment } from "../../src/controllers/upload-controller.js";

function run(file: Record<string, unknown> | undefined) {
  const json = vi.fn();
  const status = vi.fn(() => ({ json }));
  const next = vi.fn();
  uploadAttachment({ file } as unknown as Request, { status } as unknown as Response, next);
  return { json, status, next };
}

describe("uploadAttachment", () => {
  it("responds 201 with just the url for a file with no pixel size (documents)", () => {
    const { json, status } = run({ cloudinaryUrl: "https://res.cloudinary.com/x/raw/upload/v1/relay/attachments/a.pdf" });
    expect(status).toHaveBeenCalledWith(201);
    expect(json).toHaveBeenCalledWith({ url: "https://res.cloudinary.com/x/raw/upload/v1/relay/attachments/a.pdf" });
  });

  it("includes width and height for an image", () => {
    const { json } = run({
      cloudinaryUrl: "https://res.cloudinary.com/x/image/upload/v1/relay/attachments/a.png",
      cloudinaryWidth: 800,
      cloudinaryHeight: 600,
    });
    expect(json).toHaveBeenCalledWith({
      url: "https://res.cloudinary.com/x/image/upload/v1/relay/attachments/a.png",
      width: 800,
      height: 600,
    });
  });

  it("omits the size when only one dimension is present", () => {
    const { json } = run({ cloudinaryUrl: "https://res.cloudinary.com/x/image/upload/v1/a.png", cloudinaryWidth: 800 });
    expect(json).toHaveBeenCalledWith({ url: "https://res.cloudinary.com/x/image/upload/v1/a.png" });
  });

  it("passes a 500 error on when the upload produced no url", () => {
    const { next, status } = run({});
    expect(status).not.toHaveBeenCalled();
    expect(next.mock.calls[0][0]).toMatchObject({ code: 500 });
  });
});
