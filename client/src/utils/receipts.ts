// Read receipts: who has seen your latest message.

export interface Reader {
  userId: string;
  username: string;
  at: number;    // ms: they have seen every message up to this time
  live: boolean; // looking at the room right now, so they see new messages at once
}

// Parses the server's READ_RECEIPTS payload, ignoring anything malformed.
export function parseReaders(value: unknown): Reader[] {
  if (!Array.isArray(value)) return [];
  const out: Reader[] = [];
  for (const r of value) {
    if (!r || typeof r !== "object") continue;
    const { userId, username, at, live } = r as Record<string, unknown>;
    if (typeof userId !== "string" || typeof username !== "string" || typeof at !== "number") continue;
    out.push({ userId, username, at, live: live === true });
  }
  return out;
}

// Names of the other people who have seen a message sent at `sentAt`.
export function seenByNames(readers: Reader[], sentAt: number, myId: string | undefined): string[] {
  return readers
    .filter((r) => r.userId !== myId && (r.live || r.at >= sentAt))
    .map((r) => r.username);
}

// "Seen by Alan", "Seen by Alan, Bea", "Seen by Alan, Bea +2". Empty when nobody has.
export function formatSeen(names: string[], maxNames = 2): string {
  if (names.length === 0) return "";
  const shown = names.slice(0, maxNames).join(", ");
  const extra = names.length - maxNames;
  return extra > 0 ? `Seen by ${shown} +${extra}` : `Seen by ${shown}`;
}
