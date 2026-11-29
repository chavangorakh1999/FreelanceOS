export type Person = { id: string; name: string; kind: 'TEAM' | 'CLIENT' };
/** "Send brand assets @rahul" → the task "Send brand assets", assigned to Rahul. The name matches the start of a first or full name. */
export function parseAssignee(raw: string, people: Person[]): { title: string; who: Person | null } {
  const m = /\s@([\p{L}\p{N}._-]+)$/u.exec(raw.trimEnd());
  if (!m) return { title: raw.trim(), who: null };
  const q = m[1]!.toLowerCase();
  const hits = people.filter((p) => { const n = p.name.toLowerCase(); return n.replace(/\s+/g, '').startsWith(q) || n.split(/\s+/).some((w) => w.startsWith(q)); });
  return hits.length === 1 ? { title: raw.trimEnd().slice(0, m.index).trim(), who: hits[0]! } : { title: raw.trim(), who: null };
}
