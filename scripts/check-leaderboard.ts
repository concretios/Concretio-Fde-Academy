// The leaderboard ranking (src/lib/leaderboard.ts). Run: npm run test:leaderboard
import assert from 'node:assert/strict';
import { rankPeople } from '../src/lib/leaderboard';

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

console.log('leaderboard: ok');
