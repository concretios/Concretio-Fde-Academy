// One hand-in waiting for (or already given) a review: shown to a course's reviewer in the Reviews page and to admins
// in the course builder. The reviewer accepts it or asks for changes; for a final assessment, accepting completes the course.
import { useRef, useState } from 'react';
import { SUBMISSION_LABEL, SUBMISSION_LIMITS, SUBMISSION_TONE, type SubmissionRecord } from '../../shared/submissions';
import { Badge, Button, Rich } from '../ui';
import { Icon } from '../ui/icons';
import { uploadFeedbackImage } from '../lib/media';
import { PersonLink } from './PersonProfile';

export type HandIn = SubmissionRecord & {
  lessonTitle: string; name: string; email: string; reviewer: string | null;
  courseTitle?: string; slug?: string; isFinal?: boolean; task?: string; criteria?: string[]; own?: boolean;
};

export function HandInRow({ x, courseId, onDone, showCourse = false, startOpen = false }: { x: HandIn; courseId: string; onDone: () => void; showCourse?: boolean; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen && x.status === 'submitted' && !x.own);
  const [task, setTask] = useState(false);
  const [feedback, setFeedback] = useState(x.feedback ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pick = useRef<HTMLInputElement>(null);
  const [up, setUp] = useState(false);
  const addImage = async (f: File | undefined) => {
    if (!f) return;
    setUp(true); setErr('');
    try { const line = await uploadFeedbackImage(courseId, f); setFeedback((t) => `${t.trimEnd()}${t.trim() ? '\n\n' : ''}${line}`); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not upload the picture'); }
    finally { setUp(false); if (pick.current) pick.current.value = ''; }
  };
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
            <div className="stack">
              <button type="button" className="btn sm ghost" onClick={() => setTask(!task)} aria-expanded={task}>{task ? 'Hide' : 'Show'} the task{x.criteria?.length ? ' and what to look for' : ''}</button>
              {task && (
                <div className="card stack">
                  {x.task && <Rich md={x.task} />}
                  {x.criteria && x.criteria.length > 0 && <div><b className="small">What to look for</b><ul>{x.criteria.map((c, i) => <li key={i}>{c}</li>)}</ul></div>}
                </div>
              )}
            </div>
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
                <input ref={pick} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => void addImage(e.target.files?.[0])} />
                <Button size="sm" variant="ghost" disabled={busy || up} onClick={() => pick.current?.click()}>{up ? 'Uploading...' : 'Add picture'}</Button>
                {err && <span className="small warnText" role="alert">{err}</span>}
              </div>
            </>
          )}
        </div>
      )}
    </li>
  );
}
