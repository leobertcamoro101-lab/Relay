import { Response, NextFunction } from "express";
import HttpError from "../models/http-error.js";
import PushSubscription from "../models/push-subscription.js";
import { AuthRequest } from "../middleware/check-auth.js";
import { getPublicKey, parseSubscription, MAX_SUBSCRIPTIONS_PER_USER } from "../util/push.js";
import logger from "../util/logger.js";

// GET /api/push/public-key: the key the browser needs to subscribe. `enabled`
// is false when the server has no VAPID keys, and the app then simply skips push.
const publicKey = (_req: AuthRequest, res: Response) => {
  const key = getPublicKey();
  res.json({ enabled: key !== null, publicKey: key });
};

// POST /api/push/subscribe { subscription }
const subscribe = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const userId = req.userData?.userId;
  if (!userId) return next(new HttpError("Invalid request.", 422));
  if (!getPublicKey()) return next(new HttpError("Push notifications are not set up on the server.", 503));

  const parsed = parseSubscription(req.body?.subscription);
  if ("error" in parsed) return next(new HttpError(parsed.error, 422));

  try {
    await PushSubscription.findOneAndUpdate(
      { endpoint: parsed.endpoint },
      { userId, p256dh: parsed.p256dh, auth: parsed.auth },
      { upsert: true, setDefaultsOnInsert: true },
    );
    // Keep only the newest few devices per person.
    const mine = await PushSubscription.find({ userId }).sort({ updatedAt: -1 }).select("_id").lean();
    const extra = mine.slice(MAX_SUBSCRIPTIONS_PER_USER).map((s) => s._id);
    if (extra.length > 0) await PushSubscription.deleteMany({ _id: { $in: extra } });
  } catch (err) {
    logger.error({ err }, "Push subscribe failed");
    return next(new HttpError("Could not save the notification setting.", 500));
  }
  res.status(201).json({ ok: true });
};

// POST /api/push/unsubscribe { endpoint }. Only ever removes your own device.
const unsubscribe = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const userId = req.userData?.userId;
  const endpoint = req.body?.endpoint;
  if (!userId || typeof endpoint !== "string" || endpoint.length === 0 || endpoint.length > 2048) {
    return next(new HttpError("Invalid request.", 422));
  }
  try {
    await PushSubscription.deleteOne({ endpoint, userId });
  } catch (err) {
    logger.error({ err }, "Push unsubscribe failed");
    return next(new HttpError("Could not save the notification setting.", 500));
  }
  res.json({ ok: true });
};

export { publicKey, subscribe, unsubscribe };
