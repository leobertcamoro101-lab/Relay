import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import AttachmentPreview from "../../src/pages/authenticated/AttachmentPreview";
import type { MessageAttachment } from "../../src/types";

const image: MessageAttachment = { url: "https://cdn/x.png", name: "photo.png", type: "image/png", size: 1000 };
const video: MessageAttachment = { url: "https://cdn/x.mp4", name: "clip.mp4", type: "video/mp4", size: 5000 };

describe("AttachmentPreview images", () => {
  it("uses the real dimensions, so the space is reserved and the image is shown whole", () => {
    render(<AttachmentPreview attachment={{ ...image, width: 800, height: 600 }} isMine={false} />);
    const img = screen.getByRole("img", { name: "photo.png" });
    expect(img).toHaveAttribute("width", "800");
    expect(img).toHaveAttribute("height", "600");
    expect(img).toHaveClass("object-contain");
    expect(img).not.toHaveClass("object-cover");
  });

  it("falls back to a fixed-height frame when there are no dimensions (older messages)", () => {
    render(<AttachmentPreview attachment={image} isMine={false} />);
    const img = screen.getByRole("img", { name: "photo.png" });
    expect(img).not.toHaveAttribute("width");
    expect(img).toHaveClass("h-64", "object-cover");
  });

  it("falls back when only one dimension is present", () => {
    render(<AttachmentPreview attachment={{ ...image, width: 800 }} isMine={false} />);
    expect(screen.getByRole("img", { name: "photo.png" })).toHaveClass("object-cover");
  });

  it("links to the full file", () => {
    render(<AttachmentPreview attachment={{ ...image, width: 800, height: 600 }} isMine={false} />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "https://cdn/x.png");
  });
});

describe("AttachmentPreview video and documents", () => {
  it("passes video dimensions through when known", () => {
    const { container } = render(<AttachmentPreview attachment={{ ...video, width: 1280, height: 720 }} isMine={false} />);
    const el = container.querySelector("video")!;
    expect(el).toHaveAttribute("width", "1280");
    expect(el).toHaveAttribute("height", "720");
  });

  it("uses a 16:9 frame for video with no dimensions", () => {
    const { container } = render(<AttachmentPreview attachment={video} isMine={false} />);
    const el = container.querySelector("video")!;
    expect(el).not.toHaveAttribute("width");
    expect(el).toHaveClass("aspect-video");
  });

  it("shows a file card for documents", () => {
    render(
      <AttachmentPreview
        attachment={{ url: "https://cdn/r.pdf", name: "report.pdf", type: "application/pdf", size: 2048 }}
        isMine
      />
    );
    expect(screen.getByText("report.pdf")).toBeInTheDocument();
    expect(screen.getByText("2.0 KB")).toBeInTheDocument();
  });
});
