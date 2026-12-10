// Grouping issued certificates by person (src/lib/certGroups.ts). Run: npm run test:cert-groups
import assert from 'node:assert/strict';
import { groupByPerson } from '../src/lib/certGroups';

type C = { id: string; userId: string; name: string; email: string | null; issuedAt: number; status: 'valid' | 'revoked' };
const c = (id: string, userId: string, name: string, issuedAt: number, status: C['status'] = 'valid', email: string | null = `${userId}@x.io`): C => ({ id, userId, name, email, issuedAt, status });

// one group per person, certificates newest first
const g = groupByPerson([c('a', 'u1', 'Ann', 10), c('b', 'u2', 'Bob', 50), c('c', 'u1', 'Ann', 30), c('d', 'u1', 'Ann', 20)]);
assert.deepEqual(g.map((x) => x.userId), ['u2', 'u1'], 'most recent certificate first');
assert.deepEqual(g[1]!.certs.map((x) => x.id), ['c', 'd', 'a']);
assert.equal(g[1]!.latest, 30);

// two people with the same name are not merged
const same = groupByPerson([c('a', 'u3', 'Sam Lee', 1), c('b', 'u4', 'Sam Lee', 2)]);
assert.equal(same.length, 2);

// equal latest: name order
assert.deepEqual(groupByPerson([c('a', 'u1', 'Zed', 5), c('b', 'u2', 'Amy', 5)]).map((x) => x.name), ['Amy', 'Zed']);

// revoked count, null email, name and email from the newest certificate
const r = groupByPerson([c('a', 'u1', 'Old Name', 1, 'revoked', null), c('b', 'u1', 'New Name', 2, 'valid', 'new@x.io'), c('c', 'u1', 'New Name', 0, 'revoked')])[0]!;
assert.equal(r.revoked, 2);
assert.equal(r.name, 'New Name');
assert.equal(r.email, 'new@x.io');
assert.equal(groupByPerson([c('a', 'u1', 'Ann', 1, 'valid', null)])[0]!.email, null);

assert.deepEqual(groupByPerson([]), []);
console.log('cert groups: ok');
