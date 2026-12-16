// Minimal: pure white portrait page, a hairline border, left aligned, a light large name and two quiet columns of details.
import type { LayoutProps } from '../CertificateArt';
import { Credential, PaperLogo, tier, view } from './parts';

export function Minimal({ tweaks, data, logo }: LayoutProps) {
  const v = view(data);
  return (
    <div className="cta-minimal">
      <i className="cta-mn-frame" />
      <div className="cta-mn-body">
        <div className="cta-mn-top">{tweaks.showLogo && <PaperLogo logo={logo} />}</div>
        <div className="cta-mn-main">
          <div className="cta-mn-heading">{tweaks.heading}</div>
          <p className="cta-mn-small">{tweaks.intro}</p>
          <div className="cta-mn-name" data-t={tier(v.name, [14, 26, 40, 58])}>{v.name}</div>
          <p className="cta-mn-small">{v.lead}</p>
          <div className="cta-mn-course" data-t={tier(v.course, [30, 56, 84])}>{v.course}</div>
          {data?.lines && <p className="cta-mn-small">{v.detail}</p>}
          <i className="cta-mn-line" />
        </div>
        <div className="cta-mn-foot">
          <div className="cta-mn-col">
            <span>{v.date}</span>
            <span>Concretio Academy</span>
          </div>
          <div className="cta-mn-col">
            {tweaks.signature && <span className="cta-mn-sig">{tweaks.signature}</span>}
            <Credential data={data} />
          </div>
        </div>
      </div>
    </div>
  );
}
