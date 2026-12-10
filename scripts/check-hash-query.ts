// The pure parts of the URL state helpers (src/lib/hashQuery.ts): parsing a hash query and patching it.
// Run: npm run test:ui-helpers
import assert from 'node:assert/strict';
import { buildHash, isPageHash, oneOf, parseQuery, patchHash, popKind, sameRoute, undoStep } from '../src/lib/hashQuery';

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

// sameRoute: the unsaved guard asks only when the page changes, never for a query-only change (filter, drawer)
assert.ok(sameRoute('#/build/x?u=7', '#/build/x'), 'the query is ignored');
assert.ok(sameRoute('#/admin?u=1', '#/admin?u=2'));
assert.ok(sameRoute('#', '#/') && sameRoute('', '#/'), 'the bare hash is Home');
assert.ok(sameRoute('#/groups/g1/', '#/groups/g1'), 'a trailing slash is the same page');
assert.ok(!sameRoute('#/groups/g1', '#/groups/g2'), 'another group is another page');
assert.ok(!sameRoute('#/build', '#/build/new-slug'), 'a new course moving to its address is another page');
assert.ok(!sameRoute('#/', '#/courses'));

// isPageHash: an in-page anchor is never a page change (the guard ignores it on click and on Back/Forward)
assert.ok(isPageHash('#/build/x') && isPageHash('#/admin?u=7') && isPageHash('#') && isPageHash(''), 'Home and #/ routes are pages');
assert.ok(!isPageHash('#bld-details') && !isPageHash('#top') && !isPageHash('#a/b'), 'a bare anchor is not a page');

// popKind: the guard's Back / Forward / new-entry decision from the router's history.state stamps
assert.equal(popKind({ t: 5 }, { t: 9 }), 'back', 'an older entry is Back');
assert.equal(popKind({ t: 9 }, { t: 9 }), 'back', 'an equal stamp is Back (the guard re-pushes the same state)');
assert.equal(popKind({ t: 12 }, { t: 9 }), 'forward', 'a newer entry is Forward');
assert.equal(popKind(null, { t: 9 }), 'new', 'state null is a hash set by code, not Back');
assert.equal(popKind({}, { t: 9 }), 'new', 'no stamp is a new entry');
assert.equal(popKind({ t: 3 }, null), 'forward', 'no current stamp counts as 0');

// undoStep: the guard restores with history.go, never pushState, so history.length and Forward entries stay
assert.equal(undoStep('back'), 1, 'Back is undone by going forward');
assert.equal(undoStep('forward'), -1, 'Forward is undone by going back');
assert.equal(undoStep('new'), -1, 'a hash set by code is undone by going back');

console.log('hash query helpers: ok');
