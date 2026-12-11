// Helpers for message search. Kept free of Express/Mongoose so they're easy to test.

export const MIN_QUERY_LENGTH = 2;
export const MAX_QUERY_LENGTH = 100;
export const MAX_RESULTS = 20;

// Escapes every regex metacharacter so user text is only ever matched literally
// (no injection, no catastrophic-backtracking patterns like "(a+)+$").
export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Returns the trimmed query, or null when it isn't usable: not a string (e.g.
// ?q=a&q=b gives an array), too short, or too long.
export function parseSearchQuery(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const q = raw.trim();
  if (q.length < MIN_QUERY_LENGTH || q.length > MAX_QUERY_LENGTH) return null;
  return q;
}
