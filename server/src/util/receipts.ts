// Read receipts: who has seen a room's messages. Pure helpers, no database
// imports, so they can be unit-tested without Mongo.

export const MAX_READERS = 50;

export interface ReadMark {
  userId: string;
  lastReadAt: Date;
}

// One person's connection to the room right now. `hiddenAt` is the time their
// tab was hidden (they have read everything up to then); absent = visible.
export interface Presence {
  userId: string;
  visible: boolean;
  hiddenAt?: number;
}

export interface Reader {
  userId: string;
  username: string;
  at: number;    // ms: they have seen every message up to this time
  live: boolean; // looking at the room right now, so they see new messages at once
}

// Combines saved read markers with who is in the room right now. Someone with
// several tabs counts once: live if any tab is visible, else the newest time.
// People without a known name are left out.
export function buildReaders(opts: {
  marks: ReadMark[];
  present: Presence[];
  names: Record<string, string>;
}): Reader[] {
  const at = new Map<string, number>();
  const live = new Set<string>();

  for (const m of opts.marks) at.set(m.userId, Math.max(at.get(m.userId) ?? 0, m.lastReadAt.getTime()));
  for (const p of opts.present) {
    if (p.visible) live.add(p.userId);
    else if (p.hiddenAt) at.set(p.userId, Math.max(at.get(p.userId) ?? 0, p.hiddenAt));
    if (!at.has(p.userId)) at.set(p.userId, 0);
  }

  const readers: Reader[] = [];
  for (const [userId, t] of at) {
    const username = opts.names[userId];
    if (!username) continue;
    readers.push({ userId, username, at: t, live: live.has(userId) });
  }
  readers.sort((a, b) => Number(b.live) - Number(a.live) || b.at - a.at);
  return readers.slice(0, MAX_READERS);
}
