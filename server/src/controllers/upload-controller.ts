import { Request, Response, NextFunction } from "express";
import HttpError from "../models/http-error.js";

// The client already has the File object it just uploaded, so it already
// knows the name/type/size — all it needs back is where the file now
// lives. Keeping the response minimal also means this route never has to
// be trusted with echoing back client-supplied metadata as if it were
// verified.
//
// The one exception is width/height: those come from Cloudinary itself (not
// from the client), for images and video only, so the chat can reserve the
// right space for the file before it loads.
export const uploadAttachment = (req: Request, res: Response, next: NextFunction) => {
  if (!req.file?.cloudinaryUrl) {
    return next(new HttpError("File upload failed, please try again.", 500));
  }
  const { cloudinaryUrl, cloudinaryWidth, cloudinaryHeight } = req.file;
  res.status(201).json({
    url: cloudinaryUrl,
    ...(cloudinaryWidth && cloudinaryHeight ? { width: cloudinaryWidth, height: cloudinaryHeight } : {}),
  });
};
