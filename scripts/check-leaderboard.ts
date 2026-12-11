// The leaderboard ranking (src/lib/leaderboard.ts). Run: npm run test:leaderboard
import assert from 'node:assert/strict';
import { rankPeople, splitLeaders } from '../src/lib/leaderboard';

const p = (id: string, name: string, certificates: number) => ({ id, name, certificates });

// order, ranks and counts: most certificates first
const r = rankPeople([p('c', 'Cy', 0), p('b', 'Bea', 1), p('a', 'Ann', 3)]);
assert.deepEqual(r.map((x) => x.id), ['a', 'b', 'c']);
assert.deepEqual(r.map((x) => x.rank), [1, 2, 3]);
assert.deepEqual(r.map((x) => x.certificates), [3, 1, 0]);

// ties share a rank and the next rank skips; ties are listed by name
const t = rankPeople([p('d', 'Dee', 1), p('b', 'Bea', 2), p('a', 'Ann', 2), p('e', 'Eve', 0)]);
assert.deepEqual(t.map((x) => x.id), ['a', 'b', 'd', 'e']);
assert.deepEqual(t.map((x) => x.rank), [1, 1, 3, 4]);

// nobody has a certificate: everyone shares first place
assert.deepEqual(rankPeople([p('a', 'Ann', 0), p('b', 'Bea', 0)]).map((x) => x.rank), [1, 1]);

// nobody at all; the input is not changed
assert.deepEqual(rankPeople([]), []);
const input = [p('b', 'Bea', 1), p('a', 'Ann', 2)];
rankPeople(input);
assert.deepEqual(input.map((x) => x.id), ['b', 'a']);

// splitLeaders: zeros leave the ranking and sit apart, by name; ranks of the rest are unchanged (ties share, next skips)
const s = splitLeaders([p('z', 'Zed', 0), p('d', 'Dee', 1), p('b', 'Bea', 2), p('y', 'Amy', 0), p('a', 'Ann', 2)]);
assert.deepEqual(s.ranked.map((x) => x.id), ['a', 'b', 'd']);
assert.deepEqual(s.ranked.map((x) => x.rank), [1, 1, 3]);
assert.deepEqual(s.unranked.map((x) => x.id), ['y', 'z']);
assert.ok(s.unranked.every((x) => x.certificates === 0));
// a viewer with 0 certificates stays in unranked
assert.ok(s.unranked.some((x) => x.id === 'z'));
// all-zero input: nothing ranked, everyone unranked
const z = splitLeaders([p('b', 'Bea', 0), p('a', 'Ann', 0)]);
assert.deepEqual(z.ranked, []);
assert.deepEqual(z.unranked.map((x) => x.id), ['a', 'b']);
assert.deepEqual(splitLeaders([]), { ranked: [], unranked: [] });

console.log('leaderboard: ok');
