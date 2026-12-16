// Formal: a double rule border (navy outside, accent inside) with flourished corners, centred serif, a signature line.
import type { LayoutProps } from '../CertificateArt';
import { Credential, PaperLogo, Seal, tier, view } from './parts';

/** One corner flourish, drawn for the top left; CSS mirrors it into the other three corners. */
function Corner({ at }: { at: 'tl' | 'tr' | 'bl' | 'br' }) {
  return (
    <svg className="cta-fm-corner" data-at={at} viewBox="0 0 60 60" aria-hidden="true">
      <path className="ink" d="M3 57V16Q3 3 16 3H57" />
      <path className="acc" d="M10 57V24Q10 10 24 10H57" />
      <path className="leaf" d="M18 18Q21 29 33 33Q29 21 18 18Z" />
      <circle className="dot" cx="10" cy="10" r="2.6" />
    </svg>
  );
}

/** A thin rule with a diamond in the middle, set under the name. */
function Divider() {
  return (
    <svg className="cta-fm-divider" viewBox="0 0 240 14" aria-hidden="true">
      <path className="acc" d="M4 7H100M140 7H236" />
      <circle className="leaf" cx="106" cy="7" r="1.5" />
      <circle className="leaf" cx="134" cy="7" r="1.5" />
      <path className="dot" d="M120 2L125 7L120 12L115 7Z" />
      <circle className="leaf" cx="4" cy="7" r="1.6" />
      <circle className="leaf" cx="236" cy="7" r="1.6" />
    </svg>
  );
}

export function Formal({ tweaks, data, accent, logo }: LayoutProps) {
  const v = view(data);
  return (
    <div className="cta-formal">
      <i className="cta-fm-outer" />
      <i className="cta-fm-inner" />
      {(['tl', 'tr', 'bl', 'br'] as const).map((at) => <Corner key={at} at={at} />)}
      <div className="cta-fm-body">
        {tweaks.showLogo && <PaperLogo logo={logo} />}
        <div className="cta-fm-main">
          <div className="cta-fm-heading">{tweaks.heading}</div>
          <p className="cta-fm-small">{tweaks.intro}</p>
          <div className="cta-fm-name" data-t={tier(v.name, [24, 36, 52, 76])}>{v.name}</div>
          <Divider />
          <p className="cta-fm-small">{v.lead}</p>
          <div className="cta-fm-course" data-t={tier(v.course, [38, 60, 84])}>{v.course}</div>
          {data?.lines && <p className="cta-fm-small">{v.detail}</p>}
        </div>
        <div className="cta-fm-foot">
          <span className="cta-fm-date">{v.date}</span>
          <div className="cta-fm-sign">
            <span className="cta-fm-sigtext">{tweaks.signature}</span>
            <span className="cta-fm-signline">Concretio Academy</span>
          </div>
          <Seal accent={accent} />
        </div>
        <Credential data={data} />
      </div>
    </div>
  );
}
