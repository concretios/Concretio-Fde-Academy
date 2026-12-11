// The reviewer's queue (#/reviews): every hand-in of the courses this person reviews, waiting ones first.
// Approving a course's final assessment is what completes that course for the learner.
import { useState } from 'react';
import { useApi } from '../lib/api';
import { HandInRow, type HandIn } from '../components/HandInReview';
import { Badge, LoadError, PageHead } from '../ui';

export function ReviewsPage() {
  const list = useApi('/api/reviews', (j) => ({ reviewer: !!j.reviewer, pending: (j.pending ?? 0) as number, items: (j.items ?? []) as HandIn[] }));
  const [show, setShow] = useState<'waiting' | 'finals' | 'all'>('waiting');
  if (list.state === 'loading') return <p className="muted">Loading your reviews...</p>;
  if (list.state === 'error') return <div className="stack"><PageHead kicker="Reviews" title="Reviews" /><LoadError error={list.error} onRetry={list.reload} /></div>;
  const { items, reviewer } = list.data;
  if (!reviewer) return (
    <div className="stack">
      <PageHead kicker="Reviews" title="Nothing to review" />
      <div className="card notice">You are not the reviewer of any course. An admin can make you the reviewer of a course in the course builder.</div>
    </div>
  );
  const waiting = items.filter((x) => x.status === 'submitted');
  const finals = waiting.filter((x) => x.isFinal);
  const rows = show === 'waiting' ? waiting : show === 'finals' ? finals : items;
  return (
    <div className="stack">
      <PageHead kicker="Reviews" title="Hand-ins to review">Learners hand in assignments and final assessments here. Approving a final assessment completes the course for that learner.</PageHead>
      <div className="row">
        <div className="bld-filter" role="tablist" aria-label="Which hand-ins">
          <button role="tab" aria-selected={show === 'waiting'} className={show === 'waiting' ? 'on' : ''} onClick={() => setShow('waiting')}>Waiting ({waiting.length})</button>
          <button role="tab" aria-selected={show === 'finals'} className={show === 'finals' ? 'on' : ''} onClick={() => setShow('finals')}>Final assessments ({finals.length})</button>
          <button role="tab" aria-selected={show === 'all'} className={show === 'all' ? 'on' : ''} onClick={() => setShow('all')}>All ({items.length})</button>
        </div>
        {list.data.pending > 0 && <Badge tone="info">{list.data.pending} waiting for you</Badge>}
      </div>
      {rows.length === 0 && <div className="card muted">{show === 'all' ? 'No hand-ins yet.' : 'Nothing waiting. New hand-ins show up here and in your notifications.'}</div>}
      <ul className="handins">
        {rows.map((x, i) => <HandInRow startOpen={i === 0} key={`${x.courseId}:${x.userId}:${x.lessonId}:${x.submittedAt}:${x.status}`} x={x} courseId={x.courseId} showCourse onDone={list.reload} />)}
      </ul>
    </div>
  );
}
