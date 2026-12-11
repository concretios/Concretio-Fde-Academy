// Seal badge: a round medal. The course runs around the accent ring, a navy disc holds the award icon,
// and the learner name and date sit below the medal.
import { useId } from 'react';
import type { LayoutProps } from '../CertificateArt';
import { AWARD_PATH, Credential, PaperLogo, tier, view } from './parts';

const R = 38; // radius the ring text sits on, in the medal's 100 unit box

export function SealBadge({ tweaks, data, logo }: LayoutProps) {
  const v = view(data);
  const id = 'cta-ring-' + useId().replace(/:/g, '');
  // Shrink the ring text so it fits about 80% of the circle (about 0.64 em per character, Poppins 600).
  const size = Math.min(8.4, (R * 2 * Math.PI * 0.8) / (v.course.length * 0.64));
  const span = ((v.course.length * size * 0.64) / R) * (180 / Math.PI); // degrees of the ring the text covers; the dots sit in the free part
  const bottom = `M50 ${50 + R}A${R} ${R} 0 1 1 50 ${50 - R}A${R} ${R} 0 1 1 50 ${50 + R}`; // from 6 o'clock clockwise, so 50% is the top
  return (
    <div className="cta-sealb">
      <div className="cta-sb-heading">{tweaks.heading}</div>
      <svg className="cta-sb-medal" viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="49" fill="var(--cta-accent)" />
        <circle cx="50" cy="50" r="47" fill="none" stroke="#fff" strokeWidth=".5" strokeOpacity=".7" />
        <circle cx="50" cy="50" r="33.8" fill="none" stroke="#fff" strokeWidth=".5" strokeOpacity=".7" />
        <defs><path id={id} d={bottom} /></defs>
        <text className="cta-sb-ring" fontSize={size} textAnchor="middle" fill="#fff">
          <textPath href={'#' + id} startOffset="50%">{v.course}</textPath>
        </text>
        {span < 270 && [150, 180, 210].map((a) => <circle key={a} cx={50 + (R + 2.6) * Math.sin((a * Math.PI) / 180)} cy={50 - (R + 2.6) * Math.cos((a * Math.PI) / 180)} r="1.5" fill="#fff" />)}
        <circle cx="50" cy="50" r="31" fill="#0f172a" />
        <circle cx="50" cy="50" r="28" fill="none" stroke="#fff" strokeWidth=".6" strokeOpacity=".55" />
        <g transform="translate(50 50) scale(2.15) translate(-12 -11.6)" fill="none" stroke="#fff" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
          <path d={AWARD_PATH} />
        </g>
      </svg>
      <div className="cta-sb-name" data-t={tier(v.name, [18, 28, 44])}>{v.name}</div>
      <div className="cta-sb-date">{v.date}</div>
      {tweaks.showLogo && <PaperLogo logo={logo} />}
      <Credential data={data} />
    </div>
  );
}
