import { SF_LEVELS, fmtHours, sfItems, sfMinutes } from '../lib/sfProgram';
import { levelMilestone, milestoneAt } from '../../shared/milestones';
import type { SfLevel } from '../../shared/progress';
import { useAuth } from '../lib/auth';
import { href } from '../lib/router';
import { useProgress } from '../lib/store';
import { LOGO_FULL } from '../components/Sidebar';
import { Button, LinkButton, PageHead } from '../ui';
import { sfLevelStats } from './Salesforce';
import { modules } from '../content';
import { FDE_COURSE } from '../../shared/courses';
import { CourseCertificate } from './Certificates';

const longDate = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** A printable certificate for one completed level. "Save as PDF" is the browser's print dialog. */
export function CertificatePage({ level }: { level?: string }) {
  const p = useProgress();
  const auth = useAuth();
  const info = SF_LEVELS.find((l) => l.id === level);
  if (level === 'final') {
    const f = p.final;
    const name = auth.user?.name || 'Learner';
    if (!f?.passed) {
      return (
        <PageHead kicker="Certificate" title="Final assessment certificate">
          Not unlocked yet: pass the final assessment and it appears here.
          <span style={{ display: 'block', marginTop: 12 }}><LinkButton variant="primary" href={href('final')}>Go to the final assessment</LinkButton></span>
        </PageHead>
      );
    }
    // A pass the server marked earns a credential anyone can verify. An older pass, marked in the browser, keeps
    // this printable certificate with no credential ID until the learner retakes the exam.
    if (f.server) return <CourseCertificate c={FDE_COURSE} back={{ href: href('final'), label: 'Back to the final assessment' }} />;
    return (
      <>
        <div className="card notice noprint certwarn" role="note" style={{ marginBottom: 12 }}>This certificate has no credential ID, because you passed before exams were marked by the server. <a href={href('final')}>Retake the final assessment</a> to get one anyone can verify.</div>
        <div className="row noprint" style={{ marginBottom: 12, gap: 8 }}>
          <Button variant="primary" onClick={() => window.print()}>Print or save as PDF</Button>
          <LinkButton variant="ghost" href={href('progress')}>Back to my progress</LinkButton>
        </div>
        <div className="cert" role="img" aria-label={`Certificate of completion for ${name}, final assessment`}>
          <div className="certin">
            <img src={LOGO_FULL} alt="Concretio" height={34} />
            <div className="certkick">Certificate of completion</div>
            <p className="certsmall">This certifies that</p>
            <div className="certname">{name}</div>
            <p className="certsmall">has passed the final assessment of the</p>
            <div className="certlevel">Claude Code FDE Program</div>
            <p className="certsmall">{modules.length} modules, final score {Math.round((f.score / f.total) * 100)}%</p>
            <div className="certfoot"><span>Passed on {longDate(f.at)}</span><span>Concretio Academy</span></div>
          </div>
        </div>
      </>
    );
  }
  if (!info) return <PageHead title="Certificate"><a href={href('salesforce')}>Back to the Salesforce path</a></PageHead>;
  const def = levelMilestone(info.id as SfLevel);
  const at = milestoneAt(p, def);
  const s = sfLevelStats(p, info);
  if (!at) {
    return (
      <PageHead kicker="Certificate" title={`${info.title} certificate`}>
        Not unlocked yet: {s.done} of {s.total} required Salesforce items done ({s.pct}%). Finish the rest and it appears here.
        <span style={{ display: 'block', marginTop: 12 }}><LinkButton variant="primary" href={href('salesforce')}>Back to the Salesforce path</LinkButton></span>
      </PageHead>
    );
  }
  const name = auth.user?.name || 'Learner';
  return (
    <>
      <div className="row noprint" style={{ marginBottom: 12, gap: 8 }}>
        <Button variant="primary" onClick={() => window.print()}>Print or save as PDF</Button>
        <LinkButton variant="ghost" href={href('salesforce')}>Back to the Salesforce path</LinkButton>
      </div>
      <div className="cert" role="img" aria-label={`Certificate of completion for ${name}, ${info.title}`}>
        <div className="certin">
          <img src={LOGO_FULL} alt="Concretio" height={34} />
          <div className="certkick">Certificate of completion</div>
          <p className="certsmall">This certifies that</p>
          <div className="certname">{name}</div>
          <p className="certsmall">has completed every required Salesforce item of the</p>
          <div className="certlevel">Salesforce FDE Program: {info.title}</div>
          <p className="certsmall">{s.total} required items, about {fmtHours(sfMinutes(sfItems(info)))} of learning, on the FDE Program at Concretio Academy</p>
          <div className="certfoot"><span>Completed on {longDate(at)}</span><span>Concretio Academy</span></div>
        </div>
      </div>
    </>
  );
}
