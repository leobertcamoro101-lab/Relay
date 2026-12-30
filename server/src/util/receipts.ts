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
// People without a known name are left out, and so is anyone in `hide` (they
// turned "Send read receipts" off).
export function buildReaders(opts: {
  marks: ReadMark[];
  present: Presence[];
  names: Record<string, string>;
  hide?: ReadonlySet<string>;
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
    if (!username || opts.hide?.has(userId)) continue;
    readers.push({ userId, username, at: t, live: live.has(userId) });
  }
  readers.sort((a, b) => Number(b.live) - Number(a.live) || b.at - a.at);
  return readers.slice(0, MAX_READERS);
}

// The name shown for someone, matching how the server names a connection
// (`name`, capped at 20). `name` may be a virtual (firstName + lastName) that
// a lean query does not return, so fall back to the parts. "" when unknown.
export function displayName(u: { name?: unknown; firstName?: unknown; lastName?: unknown }): string {
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const full = str(u.name) || [str(u.firstName), str(u.lastName)].filter(Boolean).join(" ");
  return full.slice(0, 20);
}
