import { useEffect, useRef } from 'react';
import { dismissCelebration, useCelebration } from '../lib/celebrate';
import { useFocusTrap, useScrollLock } from '../lib/dialog';
import { href } from '../lib/router';
import { Button, LinkButton } from '../ui';

const COLORS = ['#c96442', '#2f7d5b', '#3b6fb6', '#d4a017', '#8a5cc2', '#d6537a'];
// Party popper: two cannons in the bottom corners shoot pieces up and across, then they tumble down.
// Distances are in vw / vh so the burst fills any screen. Fixed numbers, no randomness at render.
const SHOTS = [-1, 1].flatMap((side) => Array.from({ length: 22 }, (_, i) => ({
  side, color: COLORS[(i + (side > 0 ? 3 : 0)) % COLORS.length], w: 6 + (i % 3) * 2, delay: (i % 6) * 0.03,
  dx: side * (14 + ((i * 17) % 40)), dy: -(34 + ((i * 29) % 46)), rot: 180 + ((i * 71) % 540), dur: 1.9 + ((i * 7) % 8) / 10,
})));
// Fixed pieces so the burst looks the same every time and needs no randomness at render.
const PIECES = Array.from({ length: 44 }, (_, i) => ({
  left: (i * 37) % 100, delay: ((i * 13) % 20) / 20, dur: 2.4 + ((i * 7) % 12) / 10, color: COLORS[i % COLORS.length], rot: (i * 53) % 360, w: 6 + (i % 4) * 2,
}));

/** Shown when the learner has just finished a milestone. Esc or any button closes it. */
export function Celebration() {
  const { current, waiting } = useCelebration();
  const root = useRef<HTMLDivElement>(null);
  useScrollLock(!!current);
  useFocusTrap(root, !!current);
  useEffect(() => {
    if (!current) return;
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') dismissCelebration(); };
    window.addEventListener('keydown', on);
    window.addEventListener('hashchange', dismissCelebration); // following the certificate link closes the popup
    return () => { window.removeEventListener('keydown', on); window.removeEventListener('hashchange', dismissCelebration); };
  }, [current]);
  if (!current) return null;
  const { def } = current.main;
  const level = def.kind !== 'badge'; // levels, modules, courses and the final get the big treatment
  return (
    <div ref={root} className="celeb" role="dialog" aria-modal="true" aria-label={`Milestone reached: ${def.title}`}>
      <div className="confetti" aria-hidden>
        {PIECES.map((c, i) => <span key={i} style={{ left: `${c.left}%`, background: c.color, width: c.w, height: c.w * 1.6, transform: `rotate(${c.rot}deg)`, animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s` }} />)}
      </div>
      <div className="popper" aria-hidden>
        {SHOTS.map((c, i) => <span key={i} className={c.side < 0 ? 'l' : 'r'} style={{ background: c.color, width: c.w, height: c.w * 1.5, animationDelay: `${c.delay}s`, animationDuration: `${c.dur}s`, ['--dx' as string]: `${c.dx}vw`, ['--dy' as string]: `${c.dy}vh`, ['--rot' as string]: `${c.rot}deg` }} />)}
      </div>
      <div className="celebcard">
        <div className="celebicon" aria-hidden>{def.kind === 'course' ? '🎉' : level ? '🏆' : '⭐'}</div>
        <div className="small muted" style={{ textTransform: 'uppercase', letterSpacing: '.08em', fontWeight: 700 }}>{def.kind === 'level' ? 'Level complete' : def.kind === 'module' ? 'Module complete' : def.kind === 'final' ? 'Final passed' : def.kind === 'course' ? 'Course complete' : 'Badge earned'}</div>
        <h2 style={{ margin: '6px 0' }}>{def.title}</h2>
        <p className="muted" style={{ margin: '0 0 16px' }}>{def.desc}.{def.cert ? ' Your certificate is ready.' : ''}</p>
        {current.also.length > 0 && <p className="small" style={{ margin: '-6px 0 14px' }}>Also earned: <b>{current.also.map((e) => e.def.title).join(', ')}</b></p>}
        <div className="row" style={{ justifyContent: 'center', gap: 8 }}>
          {def.cert && <LinkButton variant="primary" href={href('certificate', def.cert)}>View your certificate</LinkButton>}
          <Button variant={level ? 'ghost' : 'primary'} onClick={dismissCelebration}>{waiting ? `Next (${waiting} more)` : 'Keep going'}</Button>
        </div>
      </div>
    </div>
  );
}
