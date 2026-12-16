// Pieces every layout shares: the date format, length tiers for long text, the logo, the seal and the credential block.
import type { CertData } from '../CertificateArt';

export const longDate = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** How many of the cut lengths the text is longer than: 0 for short text. Layouts turn this into a smaller font size. */
export const tier = (s: string, cuts: number[]) => cuts.filter((c) => s.length > c).length;

/** What a layout prints for the learner, the course and the date: the data, or neutral labels in placeholder mode. */
export function view(data: CertData | null) {
  const lines = data?.lines;
  return {
    name: data?.name ?? 'Learner name',
    course: data?.course ?? 'Course title',
    lead: lines?.lead ?? 'has completed the course',
    detail: lines?.detail ?? 'at Concretio Academy',
    date: `${lines?.dateLabel ?? (data ? 'Issued on' : 'Date')} ${longDate(data?.issuedAt ?? Date.now())}`,
  };
}

/** The white brand logo, tinted with a mask so it reads on paper (a filter cannot make a white image navy). */
export function PaperLogo({ logo, color = '#0f172a' }: { logo: string; color?: string }) {
  const m = `url(${logo})`;
  return <span className="cta-logo" aria-hidden="true" style={{ backgroundColor: color, maskImage: m, WebkitMaskImage: m }} />;
}

/** The award icon (a ribbon medal) on a 24 unit grid, shared by the seal, the medal and the shield header. */
export const AWARD_PATH = 'M12 14a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11z M8.8 13.2L7.5 21l4.5-2.5 4.5 2.5-1.3-7.8';

/** Round seal: the award icon inside two rings, in the accent colour. */
export function Seal({ accent }: { accent: string }) {
  return (
    <svg className="cta-seal" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="47" fill={accent} fillOpacity=".08" stroke={accent} strokeWidth="2.4" />
      <circle cx="50" cy="50" r="41" fill="none" stroke={accent} strokeWidth=".9" strokeDasharray="1.2 2.6" strokeLinecap="round" />
      <circle cx="50" cy="50" r="35" fill="none" stroke={accent} strokeWidth="1.2" />
      <g transform="translate(50 50) scale(2.2) translate(-12 -11.5)" fill="none" stroke={accent} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d={AWARD_PATH} />
      </g>
    </svg>
  );
}

/** Credential ID and verify address. Shown only when the certificate has them; the wording is the one learners know. */
export function Credential({ data }: { data: CertData | null }) {
  if (!data?.credentialId) return null;
  return (
    <div className="cta-cred">
      <span>Credential ID <b>{data.credentialId}</b></span>
      {data.verifyUrl && <span>Verify at {data.verifyUrl.replace(/^https?:\/\//, '')}</span>}
    </div>
  );
}
