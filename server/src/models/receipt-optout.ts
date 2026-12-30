import mongoose, { Schema, Model } from "mongoose";

// People who turned "Send read receipts" off: nobody sees "Seen by" for them.
// Everyone sends receipts by default, so the document exists only for people
// who opted out (turning it back on deletes it).
export interface IReceiptOptOut {
  userId: string;
}

const schema = new Schema<IReceiptOptOut>({
  userId: { type: String, required: true, unique: true },
});

const ReceiptOptOut: Model<IReceiptOptOut> = mongoose.model("ReceiptOptOut", schema);

// Which of these people opted out. Best effort: without a database connection
// (or on an error) nobody is hidden, so receipts keep working as before.
// `connected` is a parameter only so tests can say whether the database is up.
export async function getReceiptOptOuts(
  userIds: string[],
  connected: () => boolean = () => mongoose.connection.readyState === 1,
): Promise<Set<string>> {
  if (userIds.length === 0 || !connected()) return new Set();
  try {
    const docs = await ReceiptOptOut.find({ userId: { $in: userIds } }).select("userId").lean();
    return new Set(docs.map((d) => d.userId));
  } catch {
    return new Set();
  }
}

export default ReceiptOptOut;
