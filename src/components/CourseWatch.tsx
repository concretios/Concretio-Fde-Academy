import { useEffect, useRef } from 'react';
import { useApi } from '../lib/api';
import { celebrate } from '../lib/celebrate';
import { coursePct, type CourseCard } from '../lib/people';
import { getProgress, onProgressChange, type Progress } from '../lib/store';

/**
 * Celebrates the moment a course reaches 100% from something the learner just did (a lesson, the quiz, an approved final).
 * Progress loaded from the account is silent, so signing in on a new device never replays old celebrations.
 * The FDE Program has its own milestones (academyMilestones), so built-in courses are skipped here.
 */
export function CourseWatch() {
  const res = useApi('/api/courses', (j) => (j.courses ?? []) as CourseCard[]);
  const cards = useRef<CourseCard[]>([]);
  cards.current = res.state === 'ok' ? res.data.filter((c) => !c.builtin && c.open !== false) : [];
  useEffect(() => {
    let last: Progress = getProgress();
    return onProgressChange((s, silent) => {
      if (!silent) {
        const done = cards.current.filter((c) => coursePct(c, s.courses[c.id]) === 100 && coursePct(c, last.courses[c.id]) !== 100);
        celebrate(done.map((c) => ({ at: Date.now(), def: { id: 'course-' + c.id, title: c.title, desc: 'You finished every step of this course', kind: 'course' as const, ids: [] } })));
      }
      last = s;
    });
  }, []);
  return null;
}
