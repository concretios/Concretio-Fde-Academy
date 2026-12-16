// Shield badge: a rounded card, a navy to accent header with the award icon and heading, white below with the course and learner.
import type { LayoutProps } from '../CertificateArt';
import { AWARD_PATH, Credential, PaperLogo, tier, view } from './parts';

export function Shield({ tweaks, data, logo }: LayoutProps) {
  const v = view(data);
  return (
    <div className="cta-shield">
      <div className="cta-sh-head">
        {tweaks.showLogo && <PaperLogo logo={logo} color="#fff" />}
        <svg className="cta-sh-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
          <path d={AWARD_PATH} />
        </svg>
        <div className="cta-sh-heading">{tweaks.heading}</div>
      </div>
      <div className="cta-sh-body">
        <p className="cta-sh-small">{tweaks.intro}</p>
        <div className="cta-sh-name" data-t={tier(v.name, [16, 26, 40, 58])}>{v.name}</div>
        <p className="cta-sh-small">{v.lead}</p>
        <div className="cta-sh-course" data-t={tier(v.course, [24, 44, 70])}>{v.course}</div>
        <div className="cta-sh-date">{v.date}</div>
      </div>
      <Credential data={data} />
    </div>
  );
}
