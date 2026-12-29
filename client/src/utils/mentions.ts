// @mentions in the composer and in messages.

export interface MentionPerson {
  id: string;
  username: string; // the name that goes after the @ (same as the server's display name)
}

export interface MessageMention {
  userId: string;
  username: string;
}

export const MAX_MENTION_QUERY = 20;

// The @name being typed right before the caret, or null. The "@" must start the
// text or follow a space, and the query may contain spaces (names do) but not
// another "@".
export function activeMentionQuery(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at === -1) return null;
  if (at > 0 && !/\s/.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  if (query.length > MAX_MENTION_QUERY || query.includes("@") || query.includes("\n")) return null;
  return { start: at, query };
}

// People whose name starts a word with the query (case-insensitive), starts-with first.
export function matchPeople(people: MentionPerson[], query: string, limit = 5): MentionPerson[] {
  const q = query.trim().toLowerCase();
  // A trailing space after a complete name ("@Cy Cole ") means it is done.
  const finished = query.length > 0 && /\s$/.test(query);
  const scored: { p: MentionPerson; rank: number }[] = [];
  for (const p of people) {
    const name = p.username.toLowerCase();
    if (finished && name === q) continue;
    if (!q) scored.push({ p, rank: 1 });
    else if (name.startsWith(q)) scored.push({ p, rank: 0 });
    else if (name.split(/\s+/).some((w) => w.startsWith(q))) scored.push({ p, rank: 1 });
  }
  return scored.sort((a, b) => a.rank - b.rank || a.p.username.localeCompare(b.p.username)).slice(0, limit).map((s) => s.p);
}

// Puts "@Name " in place of the "@query" being typed. Returns the new text and caret.
export function insertMention(text: string, start: number, caret: number, name: string): { text: string; caret: number } {
  const insert = `@${name} `;
  return { text: text.slice(0, start) + insert + text.slice(caret), caret: start + insert.length };
}

// Ids of the picked people whose "@name" is still in the text (so deleting the
// name un-mentions them). Unique, in the order picked.
export function mentionIdsInText(text: string, picked: Map<string, string>): string[] {
  const out: string[] = [];
  for (const [id, name] of picked) if (text.includes(`@${name}`)) out.push(id);
  return out;
}

export interface TextPart {
  text: string;
  mention?: MessageMention;
}

// Splits message text into plain parts and "@name" parts, for highlighting.
export function splitMentions(text: string, mentions: MessageMention[] | undefined): TextPart[] {
  if (!mentions || mentions.length === 0 || !text) return [{ text }];
  // Longest names first so "@Alan Elliott" wins over "@Alan".
  const sorted = [...mentions].filter((m) => m.username).sort((a, b) => b.username.length - a.username.length);
  const parts: TextPart[] = [];
  let i = 0;
  let plain = "";
  while (i < text.length) {
    const hit = text[i] === "@" ? sorted.find((m) => text.startsWith(m.username, i + 1)) : undefined;
    if (hit) {
      if (plain) parts.push({ text: plain });
      plain = "";
      parts.push({ text: `@${hit.username}`, mention: hit });
      i += 1 + hit.username.length;
    } else {
      plain += text[i];
      i++;
    }
  }
  if (plain) parts.push({ text: plain });
  return parts;
}

// The @ list: people already known here first (online now, DM contacts), then
// people found by searching, each person once, at most `limit`.
export function mergePeople(known: MentionPerson[], found: MentionPerson[], limit = 5): MentionPerson[] {
  const seen = new Set<string>();
  const out: MentionPerson[] = [];
  for (const p of [...known, ...found]) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}
