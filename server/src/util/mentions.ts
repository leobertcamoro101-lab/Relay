// @mentions in room messages. Pure helpers, no database imports.
//
// The client sends the ids of the people picked from the @ list; the text holds
// "@Their Name". The server keeps only mentions that are real (looked up
// by id), allowed in the room, and still present in the text.

export const MAX_MENTIONS = 5;

export interface Mention {
  userId: string;
  username: string;
}

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

// Candidate ids from the client: strings that look like ids, once each, not
// yourself, at most MAX_MENTIONS. Anything else is ignored.
export function sanitizeMentionIds(raw: unknown, selfId: string): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const v of raw) {
    if (typeof v !== "string" || !OBJECT_ID.test(v) || v === selfId || out.includes(v)) continue;
    out.push(v);
    if (out.length >= MAX_MENTIONS) break;
  }
  return out;
}

// Keeps the mentions whose "@name" is actually in the message text.
export function mentionsInText(candidates: Mention[], text: string): Mention[] {
  return candidates.filter((m) => m.username && text.includes(`@${m.username}`));
}
