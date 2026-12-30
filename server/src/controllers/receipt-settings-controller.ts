import { Response, NextFunction } from "express";
import HttpError from "../models/http-error.js";
import ReceiptOptOut from "../models/receipt-optout.js";
import { AuthRequest } from "../middleware/check-auth.js";
import { emitReceiptSettingChanged } from "../util/receipt-settings.js";
import logger from "../util/logger.js";

// GET /api/receipt-settings: { sendReceipts } (true unless you turned it off).
const getReceiptSettings = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const userId = req.userData?.userId;
  if (!userId) return next(new HttpError("Invalid request.", 422));
  try {
    const optedOut = await ReceiptOptOut.exists({ userId });
    res.json({ sendReceipts: !optedOut });
  } catch (err) {
    logger.error({ err }, "Get receipt settings failed");
    return next(new HttpError("Could not fetch your read receipt setting.", 500));
  }
};

// PATCH /api/receipt-settings { sendReceipts: boolean }
const setReceiptSettings = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const userId = req.userData?.userId;
  const sendReceipts = req.body?.sendReceipts;
  if (!userId || typeof sendReceipts !== "boolean") {
    return next(new HttpError("Invalid request.", 422));
  }
  try {
    if (sendReceipts) await ReceiptOptOut.deleteOne({ userId });
    else await ReceiptOptOut.updateOne({ userId }, { $setOnInsert: { userId } }, { upsert: true });
  } catch (err) {
    logger.error({ err }, "Set receipt settings failed");
    return next(new HttpError("Could not save your read receipt setting.", 500));
  }
  emitReceiptSettingChanged(userId);
  res.json({ sendReceipts });
};

export { getReceiptSettings, setReceiptSettings };
