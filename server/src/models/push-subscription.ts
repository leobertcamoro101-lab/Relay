import mongoose, { Schema, Model } from "mongoose";

// One document per browser/device that turned notifications on. The endpoint is
// unique to a device, so signing in as someone else on the same browser simply
// moves it to the new user.
export interface IPushSubscription {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

const schema = new Schema<IPushSubscription>(
  {
    userId: { type: String, required: true, index: true },
    endpoint: { type: String, required: true, unique: true, maxlength: 2048 },
    p256dh: { type: String, required: true, maxlength: 200 },
    auth: { type: String, required: true, maxlength: 200 },
  },
  { timestamps: true },
);
// Each session start re-registers (touching updatedAt), so a device that hasn't
// been seen for 90 days is dropped.
schema.index({ updatedAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 });

const PushSubscription: Model<IPushSubscription> = mongoose.model("PushSubscription", schema);
export default PushSubscription;
