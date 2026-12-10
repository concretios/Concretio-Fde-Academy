// Modern: a navy band on the left (logo, seal, heading in white), a clean white grid on the right.
import type { LayoutProps } from '../CertificateArt';
import { Credential, Seal, tier, view } from './parts';

export function Modern({ tweaks, data, logo }: LayoutProps) {
  const v = view(data);
  return (
    <div className="cta-modern">
      <aside className="cta-md-band">
        <div className="cta-md-top">{tweaks.showLogo && <img className="cta-md-logo" src={logo} alt="" />}</div>
        <div className="cta-md-mid">
          <Seal accent="#ffffff" />
          <div className="cta-md-heading">{tweaks.heading}</div>
        </div>
        <div className="cta-md-org">Concretio Academy</div>
      </aside>
      <div className="cta-md-right">
        <i className="cta-md-rule" />
        <div className="cta-md-main">
          <p className="cta-md-small">{tweaks.intro}</p>
          <div className="cta-md-name" data-t={tier(v.name, [20, 32, 46, 68])}>{v.name}</div>
          <p className="cta-md-small">{v.lead}</p>
          <div className="cta-md-course" data-t={tier(v.course, [34, 54, 78])}>{v.course}</div>
          {data?.lines && <p className="cta-md-small">{v.detail}</p>}
        </div>
        <div className="cta-md-foot">
          <div className="cta-md-left">
            <span>{v.date}</span>
            {tweaks.signature && <span className="cta-md-sig">{tweaks.signature}</span>}
          </div>
          <Credential data={data} />
        </div>
      </div>
    </div>
  );
}
