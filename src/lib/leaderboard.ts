// Who holds how many certificates, for the leaderboard everyone can see. The server sends names and counts only
// (/api/leaderboard), so nothing about courses, progress or email can reach this page. Ties share a rank.

export interface LeaderInput { id: string; name: string; certificates: number }
export interface LeaderRow extends LeaderInput {
  rank: number; // competition ranking: ties share a rank and the next rank skips (1, 2, 2, 4)
}

export function rankPeople(people: LeaderInput[]): LeaderRow[] {
  const rows: LeaderRow[] = people.map((p) => ({ ...p, rank: 0 }));
  rows.sort((a, b) => b.certificates - a.certificates || a.name.localeCompare(b.name));
  for (const r of rows) r.rank = 1 + rows.filter((o) => o.certificates > r.certificates).length;
  return rows;
}

/** The ranking proper (1 or more certificates, ranks as rankPeople gives them) and, apart from it, everyone with none, by name. */
export function splitLeaders(people: LeaderInput[]): { ranked: LeaderRow[]; unranked: LeaderRow[] } {
  const rows = rankPeople(people);
  return { ranked: rows.filter((r) => r.certificates >= 1), unranked: rows.filter((r) => r.certificates < 1) };
}
