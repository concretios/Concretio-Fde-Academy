// Issued certificates grouped by person, so the admin list shows one card per employee. The key is the user id,
// never the name: two people can share a name, and the email is null once a user is removed.
export interface PersonCerts<T> {
  userId: string; name: string; email: string | null;
  certs: T[]; // newest first
  latest: number; // issued time of the newest
  revoked: number; // how many are revoked
}

type Row = { userId: string; name: string; email: string | null; issuedAt: number; status: 'valid' | 'revoked' };

/** People ordered by their newest certificate (then name). Name and email are taken from that newest certificate. */
export function groupByPerson<T extends Row>(certs: T[]): PersonCerts<T>[] {
  const by = new Map<string, T[]>();
  for (const c of certs) by.set(c.userId, [...(by.get(c.userId) ?? []), c]);
  return [...by.values()].map((list) => {
    const sorted = [...list].sort((a, b) => b.issuedAt - a.issuedAt);
    const first = sorted[0]!;
    return { userId: first.userId, name: first.name, email: first.email, certs: sorted, latest: first.issuedAt, revoked: sorted.filter((c) => c.status === 'revoked').length };
  }).sort((a, b) => b.latest - a.latest || a.name.localeCompare(b.name));
}
