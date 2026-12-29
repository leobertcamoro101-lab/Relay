import type { MentionPerson } from "./mentions";

export type SearchPeople = (query: string, signal?: AbortSignal) => Promise<MentionPerson[]>;

const MAX_NAME = 20; // the server keeps mention names to 20 characters

// Looks people up by name for the @ list (GET /users?q=...&scope=name). The name
// after the @ is built the same way as for DM contacts. Anything unexpected
// gives an empty list: the @ list still works with the people already known.
export async function fetchMentionPeople(
  token: string | null | undefined,
  query: string,
  signal?: AbortSignal,
): Promise<MentionPerson[]> {
  if (!token || !query.trim()) return [];
  const url = `${import.meta.env.VITE_BACKEND_URL}/users?scope=name&q=${encodeURIComponent(query.trim())}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal });
  if (!res.ok) return [];
  const data = (await res.json()) as { users?: unknown };
  if (!Array.isArray(data.users)) return [];
  const out: MentionPerson[] = [];
  for (const u of data.users as Array<Record<string, unknown>>) {
    const id = typeof u?.id === "string" ? u.id : "";
    const first = typeof u?.firstName === "string" ? u.firstName.trim() : "";
    const last = typeof u?.lastName === "string" ? u.lastName.trim() : "";
    const username = `${first} ${last}`.trim().slice(0, MAX_NAME);
    if (id && username) out.push({ id, username });
  }
  return out;
}
