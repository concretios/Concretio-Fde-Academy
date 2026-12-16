# Certificate redesign and admin certificate templates: plan

Branch `feat/full-ui-revamp`. Plan only, nothing built yet. Execute with `superpowers:subagent-driven-development` (Sonnet implementers, one task at a time, review after each).

## Goal

1. Redesign the learner certificate page and the certificate itself (today: a plain card, gold double border, centred text).
2. Add a **Templates** tab for admins next to the existing issued list on `#/certificates`: six unique built in templates (certificates and badges), one default, light customisation, and assignment to courses. No upload.

## Decisions made by the user

| Question | Answer |
|---|---|
| Upload | Removed. Admins do not upload artwork. The app ships 5 to 6 unique templates. |
| Badges | Same template system with a second shape: certificate (page) or badge (square or round card). A course can have one of each. |
| Default | One template is always the default. It is the current look, redesigned, so courses with no assignment keep working. |

## What exists today (do not break)

| Area | Fact |
|---|---|
| Learner page | `CourseCertificate` in `src/pages/Certificates.tsx`: top bar (Print or save as PDF, Copy verify link, Open verify page, Back), then `.cert` markup. Also used for the FDE Program final. |
| Legacy pages | `src/pages/Certificate.tsx` renders `.cert` for Salesforce levels and for old browser only FDE passes (no credential ID). |
| Admin page | `CertificatesAdminPage`: search, list, revoke or reinstate. Route `certificates`, admin only, sidebar item under Manage. |
| Record | `CertificateRecord` has snapshots of name and course title; no template field. Issued once per user and course. |
| Print | `@media print` in `styles.css`: landscape page, hides chrome. |
| Revoked | Faded certificate with a REVOKED stamp. Must stay. |
| Courses | `academy_courses` table with columns added by `ALTER TABLE ... IF NOT EXISTS`; the file store mirrors it in `db.courses`. |

## The six templates (my call, change the names or mix if you want)

| Id | Shape | Look |
|---|---|---|
| `classic` (default) | Certificate, landscape | Redesigned current look: warm white paper, navy frame with corner marks, centred, serif name, seal with the award icon. |
| `modern` | Certificate, landscape | Left navy band with logo and seal, content right aligned to a clean grid, sans display name, blue accent rule. |
| `minimal` | Certificate, portrait | Lots of white, hairline border, small caps heading, name large and light, details in two quiet columns. |
| `formal` | Certificate, landscape | Double rule border, laurel style corners drawn in CSS and inline SVG, centred serif, signature line. |
| `seal` | Badge, round | Round medal: ring text with the course, award icon centre, name and date below. |
| `shield` | Badge, square | Rounded square card with a blue gradient header, icon, course title, learner name, date. |

Blue accent only on the UI; the templates use the brand navy and blue. The accent can be changed per template from a fixed set of six brand safe colours (blue, navy, teal, green, plum, slate), each checked for contrast against its paper.

## Design

### Data

```ts
type TemplateShape = 'certificate' | 'badge';
interface TemplateDef { id: TemplateId; name: string; shape: TemplateShape; orientation: 'landscape' | 'portrait' | 'square'; blurb: string }  // in code
interface TemplateTweaks { accent: AccentKey; showLogo: boolean; heading: string; intro: string; signature: string }                  // admin edits, stored
interface CertSettings { defaultCertificate: TemplateId; defaultBadge: TemplateId; tweaks: Partial<Record<TemplateId, TemplateTweaks>> }  // one stored row
```

- Template layouts live in code (`shared/certTemplates.ts` for the list and validation, `src/components/CertificateArt.tsx` for rendering). Nothing is created or deleted by admins, so there are no custom rows, no media, no storage dependency.
- The only stored data: one settings record (new table `academy_cert_settings`, one JSON row, and `db.certSettings` in the file store) and two new course fields `certTemplateId` and `badgeTemplateId` (`string | null`, null means the default), added by `ALTER TABLE academy_courses ADD COLUMN IF NOT EXISTS`.
- `CertificateRecord` gains `templateId` (snapshot at issue; null on old rows renders with the default). Editing tweaks restyles every certificate using that template; reassigning a course affects only certificates issued afterwards.
- Server validation (pure functions in the shared file, same checks on the client): template id must exist and match the shape (a badge id cannot be set as a certificate template); accent is one of the six keys; heading 1 to 60, intro 1 to 120, signature 0 to 60 characters, plain text only (rendered as text, never as HTML); the default must be a certificate for `defaultCertificate` and a badge for `defaultBadge`.

### Rendering (`src/components/CertificateArt.tsx`)

- One component: `<CertificateArt templateId tweaks record|null placeholder />` with the six layouts. An artboard with `aspect-ratio` from the orientation; text sized in container query units so it scales the same on screen, in print and in thumbnails.
- Used by the learner page, the legacy pages (no credential then, so the ID and verify lines are hidden), the admin gallery and the editor preview.
- Placeholder mode shows neutral labels such as "Learner name" and "Course title", marked as sample, never invented people or courses.
- Revoked stamp, credential ID and verify line are kept exactly.
- Print: `@page` size follows the orientation (class set before `window.print()`), `print-color-adjust: exact`.

### Learner page

- Header bar: one primary action (Print or save as PDF), Copy verify link secondary, Open verify page and Back as quiet links; a Certificate and Badge switch when the course has a badge template.
- Artboard centred, up to about 960px wide, neutral page background. On mobile it scales to the width without horizontal scroll and the actions stack.

### Admin Templates tab

- `#/certificates` becomes tabs: **Issued** (current list, unchanged) and **Templates**, with `?tab=templates` in the URL (`useHashQuery`), the same tab style as Members and roles.
- Gallery of six cards with filter chips (All, Certificates, Badges): live thumbnail, name, short description, Default pill, "Used by N courses". Actions: Set as default (for its shape), Customise, Assign.
- Customise (a `Modal` panel): accent (six swatches), show logo, heading, intro, signature, with a live preview and a Reset to original button.
- Assign: from a template ("Used by" opens a multi select course picker built on `SearchSelect`) and from the course builder settings ("Certificate template" and "Badge template" selects). Both write the same two course fields.
- Confirm dialogs for Reset and for changing the default.
- Default selected: the default certificate (Classic) and default badge (Seal) are always the selected ones. The gallery opens with them highlighted and marked Default, and the preview shows the default certificate first. A course with no assignment shows "Default (Classic)" selected in its template select, so nothing needs choosing for a course to get a certificate. A fresh install has both defaults set; the settings can never be empty.

## Tasks

| # | Task | Files (new unless noted) | Done when |
|---|---|---|---|
| 1 | Shared model and validation | `shared/certTemplates.ts`, `scripts/check-cert-templates.ts`, `package.json` (`test:cert-templates`) | List of six, accent palette, validators tested: unknown id, wrong shape, bad accent, over long text, default of the wrong shape all rejected. |
| 2 | Server: settings, course fields, issuing | `server/store.ts`, `server/app.ts`, `shared/courses.ts`, `shared/certificates.ts`, `scripts/api-smoke.ts` | Admin can read and save settings and assign templates; non admin gets 403; issuing records `templateId`; the learner certificate response carries the resolved template and tweaks; Postgres and file store both migrate cleanly. |
| 3 | Renderer, six layouts, redesigned page | `src/components/CertificateArt.tsx`, `src/styles/certificate.css`, `src/pages/Certificates.tsx`, `src/pages/Certificate.tsx`, `src/styles.css` (remove old `.cert*` rules) | All six render at 1440, 1024, 820, 390 with no overflow; print preview landscape and portrait; revoked stamp; legacy pages still work. |
| 4 | Admin Templates tab | `src/pages/CertificatesAdmin.tsx` (split from `Certificates.tsx`), `src/styles/cert-templates.css` | Tabs, gallery, filters, set default, empty and loading states, no overflow at the three widths. |
| 5 | Customise panel | `src/pages/CertTemplateEditor.tsx` | Accent, logo, texts, live preview, reset, server error messages shown. |
| 6 | Assign to courses | `src/pages/CertificatesAdmin.tsx`, `src/pages/CourseBuilder.tsx` (settings only) | Assign from both places; the learner certificate uses the assigned template; unassigned courses use the default. |
| 7 | Badge on the learner page | `src/pages/Certificates.tsx` | Certificate and Badge switch appears only when the course has a badge template; both print. |
| 8 | QA and gates | `docs/design/qa-certificates.md` | See Verification. |

Tasks 1 and 2 first, then 3 to 7 in order. Each gets a Sonnet implementer and a Sonnet reviewer; the review of task 2 uses the more capable model because it touches the issuing path and persistence. Task 3 is the largest (six layouts) and may be split into two agents: classic, modern, minimal and formal, then the two badges.

## Verification

- Gates: `typecheck`, `build` (from PowerShell; it fails from Git Bash), `test:cert-templates`, `test:api`, `test:contrast` (add each accent on each paper, and the editor controls), `check:links`, `test:ui-helpers`.
- Live checks with Playwright: every template at 1440, 1024, 820 and 390 with no horizontal overflow; print to PDF in landscape and portrait through `page.pdf`, looked at as images; admin Templates tab at three widths in light and dark; overlay rule for the Customise panel (page behind does not scroll, focus trapped, Esc closes).
- Regression: issuing a certificate by completing a course, revoke and reinstate, the public verify page, the FDE Program final certificate, Salesforce level certificates.

## Risks and open items

| Risk | Handling |
|---|---|
| Six distinct layouts in CSS is the bulk of the work | Task 3 may be split in two. Layouts use only CSS and a few inline SVG shapes, no images, so there is nothing to host and printing is reliable. |
| Long names or course titles overflow a layout | Each layout clamps lines and reduces size by length; tested with a 60 character name and a 100 character title. |
| Admin edits restyle old certificates | By design; stated in the Customise panel. |
| Fonts in print | Use the already loaded Poppins and Inter plus a system serif stack; check the PDF output. |

## Out of scope

Uploaded artwork, custom or duplicated templates, field placement, server side PDF generation, email or LinkedIn sharing, per learner overrides, template versioning, downloading a badge as an image, a public badge gallery page.

## Cost

No new dependencies and no storage. Build work is about 7 implementer and 7 reviewer agent sessions on Sonnet plus one final whole branch review; I have not priced it, so check current Sonnet pricing if cost matters.
