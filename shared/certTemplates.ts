// Certificate and badge templates. The layouts live in code (src/components/CertificateArt.tsx); this file holds the
// list, the admin editable tweaks and their validation, so the server and the client apply the same rules.
// Pure functions only. Error messages are shown to admins as written.

export type TemplateShape = 'certificate' | 'badge';
export type TemplateId = 'classic' | 'modern' | 'minimal' | 'formal' | 'seal' | 'shield';
export type AccentKey = 'blue' | 'navy' | 'teal' | 'green' | 'plum' | 'slate';
export interface TemplateDef { id: TemplateId; name: string; shape: TemplateShape; orientation: 'landscape' | 'portrait' | 'square'; blurb: string }
export interface TemplateTweaks { accent: AccentKey; showLogo: boolean; heading: string; intro: string; signature: string }
export interface CertSettings { defaultCertificate: TemplateId; defaultBadge: TemplateId; tweaks: Partial<Record<TemplateId, TemplateTweaks>> }

export const TEMPLATES: TemplateDef[] = [
  { id: 'classic', name: 'Classic', shape: 'certificate', orientation: 'landscape', blurb: 'Warm white paper with a navy frame, a centred serif name and a seal.' },
  { id: 'modern', name: 'Modern', shape: 'certificate', orientation: 'landscape', blurb: 'A navy side band with the logo and seal, and a clean grid on the right.' },
  { id: 'minimal', name: 'Minimal', shape: 'certificate', orientation: 'portrait', blurb: 'Portrait page with plenty of white, a hairline border and a light, large name.' },
  { id: 'formal', name: 'Formal', shape: 'certificate', orientation: 'landscape', blurb: 'A double rule border with ornate corners, a centred serif and a signature line.' },
  { id: 'seal', name: 'Seal', shape: 'badge', orientation: 'square', blurb: 'A round medal with the course around the ring and the award icon in the centre.' },
  { id: 'shield', name: 'Shield', shape: 'badge', orientation: 'square', blurb: 'A rounded card with a blue header, the icon, the course title and the learner name.' },
];

/** Six brand safe colours. Each is dark enough for white text and for text on warm white paper (#fffdf8), 4.5:1 or better. */
export const ACCENTS: Record<AccentKey, { label: string; hex: string }> = {
  blue: { label: 'Blue', hex: '#1d4ed8' },
  navy: { label: 'Navy', hex: '#0b2a5b' },
  teal: { label: 'Teal', hex: '#0f766e' },
  green: { label: 'Green', hex: '#15803d' },
  plum: { label: 'Plum', hex: '#86198f' },
  slate: { label: 'Slate', hex: '#475569' },
};

export const DEFAULT_SETTINGS: CertSettings = { defaultCertificate: 'classic', defaultBadge: 'seal', tweaks: {} };
export const DEFAULT_TWEAKS: TemplateTweaks = { accent: 'blue', showLogo: true, heading: 'Certificate of completion', intro: 'This certifies that', signature: '' };

export const templateById = (id: unknown): TemplateDef | null => TEMPLATES.find((t) => t.id === id) ?? null;

const isAccent = (v: unknown): v is AccentKey => typeof v === 'string' && Object.prototype.hasOwnProperty.call(ACCENTS, v);

/** The tweaks to render with: stored tweaks over the defaults. Badges default to a shorter heading. */
export function resolveTweaks(settings: CertSettings, id: TemplateId): TemplateTweaks {
  const base = templateById(id)?.shape === 'badge' ? { ...DEFAULT_TWEAKS, heading: 'Course complete' } : DEFAULT_TWEAKS;
  return { ...base, ...settings.tweaks[id] };
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string };
// Control characters (Cc) plus the line and paragraph separators.
const CONTROL = /[\p{Cc}\p{Zl}\p{Zp}]/u;

function text(raw: unknown, label: string, min: number, max: number): Result<string> {
  if (typeof raw !== 'string') return { ok: false, error: `${label} must be text.` };
  const v = raw.trim();
  if (CONTROL.test(v)) return { ok: false, error: `${label} cannot contain control characters.` };
  if (v.length < min || v.length > max) return { ok: false, error: min ? `${label} must be ${min} to ${max} characters.` : `${label} can be at most ${max} characters.` };
  return { ok: true, value: v };
}

export function validateTweaks(raw: unknown): Result<TemplateTweaks> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'The template settings are missing.' };
  const r = raw as Record<string, unknown>;
  if (!isAccent(r.accent)) return { ok: false, error: 'Pick one of the listed accent colours.' };
  if (typeof r.showLogo !== 'boolean') return { ok: false, error: 'Show logo must be on or off.' };
  const heading = text(r.heading, 'The heading', 1, 60);
  if (!heading.ok) return heading;
  const intro = text(r.intro, 'The intro line', 1, 120);
  if (!intro.ok) return intro;
  const signature = text(r.signature ?? '', 'The signature', 0, 60);
  if (!signature.ok) return signature;
  return { ok: true, value: { accent: r.accent, showLogo: r.showLogo, heading: heading.value, intro: intro.value, signature: signature.value } };
}

export function validateSettings(raw: unknown): Result<CertSettings> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'The certificate settings are missing.' };
  const r = raw as Record<string, unknown>;
  const cert = templateById(r.defaultCertificate);
  if (!cert) return { ok: false, error: 'The default certificate template does not exist.' };
  if (cert.shape !== 'certificate') return { ok: false, error: 'The default certificate must be a certificate template.' };
  const badge = templateById(r.defaultBadge);
  if (!badge) return { ok: false, error: 'The default badge template does not exist.' };
  if (badge.shape !== 'badge') return { ok: false, error: 'The default badge must be a badge template.' };
  const rawTweaks = r.tweaks ?? {};
  if (typeof rawTweaks !== 'object' || Array.isArray(rawTweaks) || rawTweaks === null) return { ok: false, error: 'The template tweaks are invalid.' };
  const tweaks: Partial<Record<TemplateId, TemplateTweaks>> = {};
  for (const [key, val] of Object.entries(rawTweaks)) {
    const t = templateById(key);
    if (!t) return { ok: false, error: `Unknown template "${key.slice(0, 40)}".` };
    const v = validateTweaks(val);
    if (!v.ok) return { ok: false, error: `${t.name}: ${v.error}` };
    tweaks[t.id] = v.value;
  }
  return { ok: true, value: { defaultCertificate: cert.id, defaultBadge: badge.id, tweaks } };
}

/** A course's own choices. Null or undefined means the default. A badge in the certificate slot, or the reverse, is an error. */
export function validateCourseTemplates(raw: { certTemplateId?: unknown; badgeTemplateId?: unknown }): Result<{ certTemplateId: TemplateId | null; badgeTemplateId: TemplateId | null }> {
  const one = (v: unknown, shape: TemplateShape): Result<TemplateId | null> => {
    if (v === null || v === undefined) return { ok: true, value: null };
    const t = templateById(v);
    if (!t) return { ok: false, error: `The ${shape} template does not exist.` };
    if (t.shape !== shape) return { ok: false, error: `The ${shape} template must be a ${shape} style.` };
    return { ok: true, value: t.id };
  };
  const cert = one(raw.certTemplateId, 'certificate');
  if (!cert.ok) return cert;
  const badge = one(raw.badgeTemplateId, 'badge');
  if (!badge.ok) return badge;
  return { ok: true, value: { certTemplateId: cert.value, badgeTemplateId: badge.value } };
}

/** The course's choice when it is valid and of this shape, else the settings default. */
export function pickTemplate(settings: CertSettings, shape: TemplateShape, courseChoice: string | null | undefined): TemplateId {
  const t = templateById(courseChoice);
  if (t && t.shape === shape) return t.id;
  return shape === 'certificate' ? settings.defaultCertificate : settings.defaultBadge;
}
