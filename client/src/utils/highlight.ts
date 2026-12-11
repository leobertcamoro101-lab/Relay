// Splits text into runs, flagging the ones that match the query (case-insensitive,
// literal match: the query is never treated as a pattern). Used to <mark> hits.
export interface TextRun {
  text: string;
  match: boolean;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function splitHighlight(text: string, query: string): TextRun[] {
  const q = query.trim();
  if (!q || !text) return text ? [{ text, match: false }] : [];
  const re = new RegExp(`(${escapeRegex(q)})`, "ig");
  return text
    .split(re)
    .filter((part) => part !== "")
    .map((part) => ({ text: part, match: part.toLowerCase() === q.toLowerCase() }));
}

// A short window of `text` around the first hit, with "…" where it was cut, so a
// long message still shows the part that matched. Short text is returned whole.
export function snippetAround(text: string, query: string, max = 90): string {
  if (text.length <= max) return text;
  const at = text.toLowerCase().indexOf(query.trim().toLowerCase());
  if (at < 0) return text.slice(0, max) + "…";
  const start = Math.max(0, Math.min(at - 25, text.length - max));
  const end = Math.min(text.length, start + max);
  return (start > 0 ? "…" : "") + text.slice(start, end) + (end < text.length ? "…" : "");
}
