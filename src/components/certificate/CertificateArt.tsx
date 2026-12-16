// The certificate artboard. One component draws every template; the layouts live in ./layouts and are picked by
// template id from LAYOUTS below. Text is sized in container query units (see styles/certificate.css), so the
// same markup scales on screen, in print and in thumbnails. data = null draws a neutral sample (placeholder mode).
import type { ComponentType, CSSProperties } from 'react';
import { ACCENTS, templateById, type TemplateId, type TemplateTweaks } from '../../../shared/certTemplates';
import { LOGO_FULL } from '../Sidebar';
import { Classic } from './layouts/Classic';
import { Formal } from './layouts/Formal';
import { Minimal } from './layouts/Minimal';
import { Modern } from './layouts/Modern';
import { SealBadge } from './layouts/SealBadge';
import { Shield } from './layouts/Shield';
import '../../styles/certificate.css';

export interface CertData {
  name: string; course: string; issuedAt: number; credentialId: string | null; verifyUrl: string | null; revoked: boolean;
  /** Wording for pages whose text differs from a course certificate (the legacy Salesforce and FDE pass pages). */
  lines?: { lead: string; detail: string; dateLabel: string };
}
export interface LayoutProps { tweaks: TemplateTweaks; data: CertData | null; accent: string; logo: string }

export const LAYOUTS: Record<TemplateId, ComponentType<LayoutProps>> = {
  classic: Classic,
  modern: Modern,
  minimal: Minimal,
  formal: Formal,
  seal: SealBadge,
  shield: Shield,
};

export function CertificateArt({ templateId, tweaks, data, label }: { templateId: TemplateId; tweaks: TemplateTweaks; data: CertData | null; label?: string }) {
  const def = templateById(templateId) ?? templateById('classic')!;
  const Layout = LAYOUTS[def.id];
  const accent = ACCENTS[tweaks.accent]?.hex ?? ACCENTS.blue.hex;
  const aria = label ?? (data ? `Certificate of completion for ${data.name}, ${data.course}` : `${def.name} ${def.shape} sample`);
  return (
    <div className="cta-wrap" data-orient={def.orientation}>
      {!data && <span className="cta-sample">Sample</span>}
      <div className="cta-board" data-orient={def.orientation} data-revoked={data?.revoked ? '' : undefined} role="img" aria-label={aria} style={{ '--cta-accent': accent } as CSSProperties}>
        <div className="cta-content"><Layout tweaks={tweaks} data={data} accent={accent} logo={LOGO_FULL} /></div>
      </div>
    </div>
  );
}
