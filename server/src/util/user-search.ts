// Builds the database filter for GET /users?q=. Pure: no database import, so it
// is easy to test.
import { escapeRegex } from "./escape-regex.js";

export const MAX_SEARCH_QUERY = 50;
const MAX_NAME_WORDS = 3;

// ?q= can arrive as an array or object (?q[a]=1), so only a string is accepted;
// the length is capped so a huge pattern can't be used to slow the query down.
export function parseSearchQuery(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().slice(0, MAX_SEARCH_QUERY) : "";
}

// Never yourself. Input is matched as plain text, never as a regular expression.
//
// Default (the "Find people" box): the text may be part of a first name, last
// name or email.
//
// nameOnly (the @mention list): names only, never email, and every word has to
// match a first or last name, so "Leobert Ca" finds Leobert Camoro.
export function buildUserSearchFilter(query: string, selfId: string | undefined, nameOnly = false) {
  const match = (text: string) => ({ $regex: escapeRegex(text), $options: "i" });

  if (!nameOnly) {
    return {
      _id: { $ne: selfId },
      $or: [{ firstName: match(query) }, { lastName: match(query) }, { email: match(query) }],
    };
  }

  const words = query.split(/\s+/).filter(Boolean).slice(0, MAX_NAME_WORDS);
  return {
    _id: { $ne: selfId },
    $and: words.map((w) => ({ $or: [{ firstName: match(w) }, { lastName: match(w) }] })),
  };
}
