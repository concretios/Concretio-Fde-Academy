import { lessonById, resourcesForLesson } from '../content';
import type { Resource } from '../content/types';
import { href } from '../lib/router';
import { useProgress } from '../lib/store';
import { Badge } from '../ui';
import { Icon } from '../ui/icons';

export function ResourceItem({ r, first, showLessons }: { r: Resource; first?: boolean; showLessons?: boolean }) {
  const title = r.title.replace(/ \((official docs|official Anthropic docs|Anthropic Academy course|Anthropic, YouTube|Anthropic research)\)$/, '');
  const watch = r.type === 'Video' || r.type === 'Course';
  return (
    <div className="resitem tcard lf-res">
      <a href={r.url} target="_blank" rel="noreferrer" className="reslink">
        <span className="tcard-top">
          <span className={`tcard-ic ${watch ? 'tone-blue' : 'tone-navy'}`} aria-hidden><Icon name={watch ? 'play' : 'book'} size={18} /></span>
          <span className="lf-res-badges">
            {first && <Badge tone="ok">Best first step</Badge>}
            <Badge tone="accent">{r.type}</Badge>
          </span>
        </span>
        <b className="tcard-title" title={title}>{title}</b>
        <span className="tcard-desc" title={r.learn}>{r.learn}</span>
        <span className="tcard-meta lf-num">{r.minutes} min</span>
      </a>
      {showLessons && r.lessons && r.lessons.length > 0 && (
        <div className="t-meta lf-res-lessons">
          <span>Helps with: </span>
          {r.lessons.map((id, i) => <span key={id}>{i > 0 && ', '}<a href={href('lesson', id)}>{lessonById(id)?.lesson.title ?? id}</a></span>)}
        </div>
      )}
    </div>
  );
}

/** Optional extras for one lesson: things to watch or do first, then things to read. Links open in a new tab. */
export function GoDeeper({ lessonId }: { lessonId: string }) {
  const p = useProgress();
  const list = resourcesForLesson(lessonId).filter((r) => r.audience !== 'salesforce' || p.profile.sf || p.profile.all);
  if (list.length === 0) return null;
  const watch = list.filter((r) => r.type === 'Video' || r.type === 'Course');
  const read = list.filter((r) => r.type === 'Docs' || r.type === 'Guide');
  const best = watch[0] ?? read[0];
  return (
    <div className="block" id="go-deeper">
      <h2 className="t-section lf-h2">Go deeper</h2>
      <p className="t-meta">Optional. You can finish the lesson without these. If you want more, start with the one marked best first step.</p>
      <div className="grid c2 lf-deeper">
        {watch.length > 0 && (
          <div className="lf-deepcol">
            <div className="t-label">Watch or take a course</div>
            {watch.map((r) => <ResourceItem key={r.id} r={r} first={r === best} />)}
          </div>
        )}
        {read.length > 0 && (
          <div className="lf-deepcol">
            <div className="t-label">Read</div>
            {read.map((r) => <ResourceItem key={r.id} r={r} first={r === best} />)}
          </div>
        )}
      </div>
    </div>
  );
}
