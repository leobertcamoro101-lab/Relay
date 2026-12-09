import { File as FileIcon, Download } from "lucide-react";
import { formatFileSize, previewImageUrl } from "../../utils/attachments";
import type { MessageAttachment } from "../../types";

// Renders an attachment inside a message bubble: inline preview for images
// and video, a downloadable file card (icon + name + size) for everything
// else (pdf, doc, zip, etc).
export default function AttachmentPreview({
  attachment,
  isMine,
}: {
  attachment: MessageAttachment;
  isMine: boolean;
}) {
  if (attachment.type.startsWith("image/")) {
    const { width, height } = attachment;
    const hasSize = !!width && !!height;
    return (
      <a href={attachment.url} target="_blank" rel="noopener noreferrer" className="block">
        {hasSize ? (
          // Real dimensions: width/height give the browser the aspect ratio up
          // front (no layout jump), and the image is shown whole, never cropped.
          <img
            src={previewImageUrl(attachment.url)}
            alt={attachment.name}
            width={width}
            height={height}
            className="h-auto max-h-64 w-auto max-w-full bg-relay-hover object-contain"
            loading="lazy"
            decoding="async"
          />
        ) : (
          // Older messages (and any upload the server couldn't measure) have no
          // size, so fall back to a fixed-height frame that still reserves space.
          <img
            src={previewImageUrl(attachment.url)}
            alt={attachment.name}
            className="h-64 w-full bg-relay-hover object-cover"
            loading="lazy"
            decoding="async"
          />
        )}
      </a>
    );
  }

  if (attachment.type.startsWith("video/")) {
    return (
      <video
        controls
        preload="metadata"
        width={attachment.width}
        height={attachment.height}
        className={`max-h-64 bg-black ${
          attachment.width && attachment.height ? "h-auto w-auto max-w-full" : "aspect-video w-full"
        }`}
      >
        <source src={attachment.url} type={attachment.type} />
        Your browser can't play this video.
      </video>
    );
  }

  return (
    <a
      href={attachment.url}
      target="_blank"
      rel="noopener noreferrer"
      className={`flex items-center gap-2 px-4 py-2.5 hover:underline ${
        isMine ? "text-white" : "text-relay-ink"
      }`}
    >
      <FileIcon size={20} className="shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{attachment.name}</span>
        <span className={`block text-xs ${isMine ? "text-white/90" : "text-relay-ink-subtle"}`}>
          {formatFileSize(attachment.size)}
        </span>
      </span>
      <Download size={16} className="shrink-0" />
    </a>
  );
}
