// Certificate templates (shared/certTemplates.ts): the list, accent contrast, validation and template choice.
// Run: npm run test:cert-templates
import assert from 'node:assert/strict';
import {
  ACCENTS, DEFAULT_SETTINGS, DEFAULT_TWEAKS, TEMPLATES, pickTemplate, resolveTweaks, templateById,
  validateCourseTemplates, validateSettings, validateTweaks,
} from '../shared/certTemplates';

const EM = String.fromCharCode(8212); // the character no message or blurb may contain
// the six templates and their shapes
assert.deepEqual(TEMPLATES.map((t) => t.id), ['classic', 'modern', 'minimal', 'formal', 'seal', 'shield']);
assert.deepEqual(TEMPLATES.map((t) => `${t.shape}/${t.orientation}`), [
  'certificate/landscape', 'certificate/landscape', 'certificate/portrait', 'certificate/landscape', 'badge/square', 'badge/square',
]);
for (const t of TEMPLATES) assert.ok(t.blurb && !t.blurb.includes(EM), `${t.id} has a plain blurb`);
assert.equal(templateById('seal')?.shape, 'badge');
assert.equal(templateById('nope'), null);
assert.equal(templateById(5), null);

// every accent reads on warm white paper and on white (WCAG contrast, 4.5:1)
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
assert.equal(Object.keys(ACCENTS).length, 6);
for (const [k, a] of Object.entries(ACCENTS)) {
  for (const paper of ['#fffdf8', '#ffffff']) assert.ok(ratio(a.hex, paper) >= 4.5, `${k} ${a.hex} on ${paper}: ${ratio(a.hex, paper).toFixed(2)}`);
}

// defaults validate
assert.ok(validateSettings(DEFAULT_SETTINGS).ok);
assert.ok(validateTweaks(DEFAULT_TWEAKS).ok);

// settings: rejects
const bad = (raw: unknown) => { const r = validateSettings(raw); assert.ok(!r.ok, JSON.stringify(raw)); if (!r.ok) assert.ok(!r.error.includes(EM)); };
bad({ ...DEFAULT_SETTINGS, defaultCertificate: 'nope' });
bad({ ...DEFAULT_SETTINGS, defaultCertificate: 'seal' }); // a badge as the certificate default
bad({ ...DEFAULT_SETTINGS, defaultBadge: 'classic' });
bad({ ...DEFAULT_SETTINGS, tweaks: { nope: DEFAULT_TWEAKS } });
bad({ ...DEFAULT_SETTINGS, tweaks: { classic: { ...DEFAULT_TWEAKS, accent: 'pink' } } });
bad(null);
bad('x');

// tweaks: rejects and trims
const t = (over: object) => validateTweaks({ ...DEFAULT_TWEAKS, ...over });
assert.ok(!t({ accent: 'pink' }).ok, 'bad accent');
assert.ok(!t({ showLogo: 'yes' }).ok, 'showLogo must be boolean');
assert.ok(!t({ heading: 'x'.repeat(61) }).ok, '61 char heading');
assert.ok(t({ heading: 'x'.repeat(60) }).ok, '60 char heading');
assert.ok(!t({ heading: '' }).ok, 'empty heading');
assert.ok(!t({ heading: '   ' }).ok, 'blank heading');
assert.ok(!t({ heading: 'a\u0000b' }).ok, 'control character');
assert.ok(!t({ intro: 'a\nb' }).ok, 'newline in intro');
assert.ok(!t({ intro: 'x'.repeat(121) }).ok);
assert.ok(!t({ signature: 'x'.repeat(61) }).ok);
assert.ok(!t({ heading: 5 }).ok, 'heading must be text');
assert.ok(!validateTweaks(null).ok);
const trimmed = t({ heading: '  Hello  ', signature: '  ' });
assert.ok(trimmed.ok && trimmed.value.heading === 'Hello' && trimmed.value.signature === '');
const noSig = validateTweaks({ accent: 'teal', showLogo: false, heading: 'H', intro: 'I' });
assert.ok(noSig.ok && noSig.value.signature === '', 'a missing signature is empty');

// course templates
assert.deepEqual(validateCourseTemplates({}), { ok: true, value: { certTemplateId: null, badgeTemplateId: null } });
assert.deepEqual(validateCourseTemplates({ certTemplateId: null, badgeTemplateId: 'shield' }), { ok: true, value: { certTemplateId: null, badgeTemplateId: 'shield' } });
assert.ok(!validateCourseTemplates({ certTemplateId: 'seal' }).ok, 'badge id as certificate');
assert.ok(!validateCourseTemplates({ badgeTemplateId: 'classic' }).ok, 'certificate id as badge');
assert.ok(!validateCourseTemplates({ certTemplateId: 'nope' }).ok);

// resolveTweaks merges stored over defaults
assert.deepEqual(resolveTweaks(DEFAULT_SETTINGS, 'classic'), DEFAULT_TWEAKS);
assert.equal(resolveTweaks(DEFAULT_SETTINGS, 'seal').heading, 'Course complete');
const stored = { ...DEFAULT_SETTINGS, tweaks: { classic: { ...DEFAULT_TWEAKS, accent: 'plum' as const, signature: 'A. Name' } } };
assert.equal(resolveTweaks(stored, 'classic').accent, 'plum');
assert.equal(resolveTweaks(stored, 'classic').signature, 'A. Name');
assert.equal(resolveTweaks(stored, 'modern').accent, 'blue', 'other templates keep the defaults');

// pickTemplate: course choice when valid and of that shape, else the default
assert.equal(pickTemplate(DEFAULT_SETTINGS, 'certificate', 'formal'), 'formal');
assert.equal(pickTemplate(DEFAULT_SETTINGS, 'certificate', null), 'classic');
assert.equal(pickTemplate(DEFAULT_SETTINGS, 'certificate', undefined), 'classic');
assert.equal(pickTemplate(DEFAULT_SETTINGS, 'certificate', 'nope'), 'classic');
assert.equal(pickTemplate(DEFAULT_SETTINGS, 'certificate', 'seal'), 'classic', 'wrong shape falls back');
assert.equal(pickTemplate(DEFAULT_SETTINGS, 'badge', 'shield'), 'shield');
assert.equal(pickTemplate(DEFAULT_SETTINGS, 'badge', 'modern'), 'seal', 'wrong shape falls back');
assert.equal(pickTemplate({ ...DEFAULT_SETTINGS, defaultCertificate: 'minimal' }, 'certificate', null), 'minimal');

console.log('cert templates: ok');
