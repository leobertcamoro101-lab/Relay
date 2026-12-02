import type { Attachment } from "../types.js";
import { parseCloudinaryUrl } from "./attachment-cleanup.js";

// Sanity bounds for the optional pixel size. Dimensions only drive layout (the
// client reserves that much room for the image before it loads), so they are
// not security-relevant, but they must be sane numbers — a huge or fractional
// value shouldn't be able to wreck the message list layout.
const MAX_DIMENSION = 20000;

export function sanitizeDimension(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value)) return undefined;
  if (value < 1 || value > MAX_DIMENSION) return undefined;
  return value;
}

// Validates an attachment a client claims to be sending with a MESSAGE or an
// edit: well-formed, not oversized, and the url must be a file in OUR Cloudinary
// account's relay/attachments folder (what POST /api/upload returns). An
// arbitrary external link is rejected, so a message can't carry a tracking
// image, a phishing "file" or a javascript: URL in an attachment card.
//
// width/height are optional (images and video only). They are kept only when
// BOTH are valid, so a half-specified size can never produce a skewed ratio.
export function sanitizeAttachment(attachment: unknown): Attachment | undefined {
  if (!attachment || typeof attachment !== "object") return undefined;
  const { url, name, type, size, width, height } = attachment as Record<string, unknown>;

  if (
    typeof url !== "string" || url.length === 0 || url.length > 2000 ||
    // must be a file our own upload route put in our Cloudinary folder, never
    // an arbitrary external link (tracking pixel, phishing "file", javascript:)
    parseCloudinaryUrl(url) === null ||
    typeof name !== "string" || name.length === 0 ||
    typeof type !== "string" || type.length === 0 || type.length > 100 ||
    typeof size !== "number" || !Number.isFinite(size) || size < 0
  ) {
    return undefined;
  }

  const w = sanitizeDimension(width);
  const h = sanitizeDimension(height);

  return {
    url,
    name: name.slice(0, 255),
    type,
    size,
    ...(w !== undefined && h !== undefined ? { width: w, height: h } : {}),
  };
}
