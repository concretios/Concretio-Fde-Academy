// The pure parts of the URL state helpers (src/lib/hashQuery.ts): parsing a hash query and patching it.
// Run: npm run test:ui-helpers
import assert from 'node:assert/strict';
import { buildHash, oneOf, parseQuery, patchHash } from '../src/lib/hashQuery';

assert.equal(parseQuery('#/admin?u=7&path=fde').get('u'), '7');
assert.equal(parseQuery('#/admin?u=7&path=fde').get('path'), 'fde');
assert.equal([...parseQuery('#/admin')].length, 0, 'no query gives empty params');
assert.equal([...parseQuery('')].length, 0, 'empty hash gives empty params');
assert.equal([...parseQuery('#/admin?')].length, 0, 'a bare ? gives empty params');
assert.equal(parseQuery('#/admin?zzz=1').get('zzz'), '1', 'unknown keys parse; pages ignore them');
assert.equal(parseQuery('#/admin?q=a%20b%26c').get('q'), 'a b&c', 'encoded values decode');
assert.equal(parseQuery('#/admin?u=1&u=2').get('u'), '1', 'repeated keys take the first');

// buildHash: no params means no "?"
assert.equal(buildHash('#/admin', new URLSearchParams()), '#/admin');
assert.equal(buildHash('#/admin', new URLSearchParams({ u: '7' })), '#/admin?u=7');

// patchHash: set, replace, remove (null), keep the rest, round trip special characters
assert.equal(patchHash('#/admin', { u: '7' }), '#/admin?u=7');
assert.equal(patchHash('#/admin?u=7&q=x', { u: null }), '#/admin?q=x');
assert.equal(patchHash('#/admin?u=7', { u: null }), '#/admin', 'removing the last key drops the ?');
assert.equal(patchHash('#/admin?q=x', { u: '9' }), '#/admin?q=x&u=9');
assert.equal(patchHash('#/admin?q=x', { q: 'y' }), '#/admin?q=y');
assert.equal(patchHash('#/admin?q=x', { zzz: null }), '#/admin?q=x', 'removing an absent key changes nothing');
assert.equal(patchHash('', { p: '3' }), '#/?p=3', 'an empty hash is the home route');
const rt = patchHash('#/admin', { q: 'a b&c=d' });
assert.equal(parseQuery(rt).get('q'), 'a b&c=d', 'special characters round trip');
assert.equal(rt.split('?')[0], '#/admin');

// oneOf: unknown or missing values fall back to the default
assert.equal(oneOf(parseQuery('#/x?status=zzz'), 'status', ['a', 'b'] as const, 'a'), 'a');
assert.equal(oneOf(parseQuery('#/x?status=b'), 'status', ['a', 'b'] as const, 'a'), 'b');
assert.equal(oneOf(parseQuery('#/x'), 'status', ['a', 'b'] as const, 'a'), 'a');

console.log('hash query helpers: ok');
