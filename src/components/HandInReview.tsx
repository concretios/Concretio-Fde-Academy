// One hand-in waiting for (or already given) a review: shown to a course's reviewer in the Reviews page and to admins
// in the course builder. The reviewer accepts it or asks for changes; for a final assessment, accepting completes the course.
import { useState } from 'react';
import { SUBMISSION_LABEL, SUBMISSION_LIMITS, SUBMISSION_TONE, type SubmissionRecord } from '../../shared/submissions';
import { Badge, Button, Rich } from '../ui';
import { Icon } from '../ui/icons';
import { PersonLink } from './PersonProfile';

export type HandIn = SubmissionRecord & {
  lessonTitle: string; name: string; email: string; reviewer: string | null;
  courseTitle?: string; slug?: string; isFinal?: boolean; task?: string; criteria?: string[]; own?: boolean;
};

export function HandInRow({ x, courseId, onDone, showCourse = false, startOpen = false }: { x: HandIn; courseId: string; onDone: () => void; showCourse?: boolean; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen && x.status === 'submitted' && !x.own);
  const [feedback, setFeedback] = useState(x.feedback ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const review = async (status: 'reviewed' | 'redo' | 'rejected') => {
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/courses/${encodeURIComponent(courseId)}/submissions/${encodeURIComponent(x.userId)}/${encodeURIComponent(x.lessonId)}`, {
        method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status, feedback }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error || `Could not save (${r.status})`); return; }
      onDone();
    } catch { setErr('The server is not reachable. Try again.'); }
    finally { setBusy(false); }
  };
  return (
    <li className={`handin ${x.status}`}>
      <button type="button" className="handin-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="grow">
          <b>{x.name}</b>{' '}
          <span className="muted small">{x.isFinal ? 'Final assessment' : x.lessonTitle}{showCourse && x.courseTitle ? `, ${x.courseTitle}` : ''}</span>
        </span>
        {x.isFinal && <Badge tone="info">Completes the course</Badge>}
        <span className="muted small">{new Date(x.submittedAt).toLocaleDateString()}{x.attempts > 1 ? `, attempt ${x.attempts}` : ''}</span>
        <Badge tone={SUBMISSION_TONE[x.status]}>{x.status === 'reviewed' && x.isFinal ? 'Approved' : SUBMISSION_LABEL[x.status]}</Badge>
      </button>
      {open && (
        <div className="stack handin-body">
          {(x.task || (x.criteria && x.criteria.length > 0)) && (
            <details className="handin-task">
              <summary>
                <span className="handin-task-chev"><Icon name="chevronDown" size={16} /></span>
                <span className="grow">The task{x.criteria?.length ? ' and what to look for' : ''}</span>
                <span className="handin-task-hint muted small" aria-hidden="true" />
              </summary>
              <div className="handin-task-body stack">
                {x.task && <Rich md={x.task} />}
                {x.criteria && x.criteria.length > 0 && <div><b className="small">What to look for</b><ul>{x.criteria.map((c, i) => <li key={i}>{c}</li>)}</ul></div>}
              </div>
            </details>
          )}
          <div className="stack">
            <b className="small"><PersonLink id={x.userId}>{x.name}</PersonLink>'s answer</b>
            {x.text && <p className="asg-text">{x.text}</p>}
            {x.link && <a href={x.link} target="_blank" rel="noreferrer">{x.link}</a>}
          </div>
          {x.reviewer && x.status !== 'submitted' && <span className="muted small">Reviewed by {x.reviewer}{x.reviewedAt ? ` on ${new Date(x.reviewedAt).toLocaleDateString()}` : ''}.</span>}
          {x.own ? <p className="muted small">This is your own hand-in. Another reviewer or an admin has to review it.</p> : (
            <>
              <label className="stack"><span className="small"><b>Feedback</b> <span className="muted">(needed when asking for changes or rejecting)</span></span>
                <textarea className="bld-text" style={{ minHeight: 72 }} rows={3} value={feedback} maxLength={SUBMISSION_LIMITS.feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="What was good, what to change" /></label>
              <div className="row">
                <Button size="sm" variant="primary" disabled={busy || x.status === 'reviewed'} onClick={() => void review('reviewed')}><Icon name="check" size={15} />{x.isFinal ? 'Approve and complete the course' : 'Accept'}</Button>
                <Button size="sm" disabled={busy || !feedback.trim()} title={!feedback.trim() ? 'Write what to change first' : undefined} onClick={() => void review('redo')}>Ask for changes</Button>
                <Button size="sm" variant="danger" disabled={busy || !feedback.trim()} title={!feedback.trim() ? 'Write why first' : 'The learner cannot hand in again until you reopen it'} onClick={() => void review('rejected')}>Reject</Button>
                {err && <span className="small warnText" role="alert">{err}</span>}
              </div>
            </>
          )}
        </div>
      )}
    </li>
  );
}
