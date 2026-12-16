// Classic: warm white paper, a navy frame with an inner hairline and corner marks, centred serif name and a seal.
import type { LayoutProps } from '../CertificateArt';
import { Credential, PaperLogo, Seal, tier, view } from './parts';

export function Classic({ tweaks, data, accent, logo }: LayoutProps) {
  const v = view(data);
  return (
    <div className="cta-classic">
      <i className="cta-cl-frame" />
      <i className="cta-cl-corner" data-at="tl" /><i className="cta-cl-corner" data-at="tr" />
      <i className="cta-cl-corner" data-at="bl" /><i className="cta-cl-corner" data-at="br" />
      <div className="cta-cl-body">
        {tweaks.showLogo && <PaperLogo logo={logo} />}
        <div className="cta-cl-main">
          <div className="cta-cl-heading">{tweaks.heading}</div>
          <p className="cta-cl-small">{tweaks.intro}</p>
          <div className="cta-cl-name" data-t={tier(v.name, [24, 36, 52, 76])}>{v.name}</div>
          <p className="cta-cl-small">{v.lead}</p>
          <div className="cta-cl-course" data-t={tier(v.course, [38, 60, 84])}>{v.course}</div>
          {data?.lines && <p className="cta-cl-small">{v.detail}</p>}
          <Seal accent={accent} />
        </div>
        <div className="cta-cl-foot">
          <span className="cta-cl-date">{v.date}</span>
          <span className="cta-cl-sig">{tweaks.signature && <span>{tweaks.signature}</span>}</span>
          <span className="cta-cl-org">Concretio Academy</span>
        </div>
        <Credential data={data} />
      </div>
    </div>
  );
}
