// Optional steps: they never hold a course up, they survive saving, and the certification steps can be brought up to date.
import { completion } from '../shared/certificates.js';
import { validateCourseInput, type Course, type CourseLesson } from '../shared/courses.js';
import { certificationSteps, withCertifications } from '../server/certifications.js';
import { claudeFdeCourse } from '../server/programCourses.js';

let bad = 0;
const must = (name: string, ok: boolean) => { if (!ok) { bad++; console.error('FAIL', name); } else console.log('ok  ', name); };

const steps: CourseLesson[] = [
  { id: 'a', title: 'A', body: 'x' },
  { id: 'b', title: 'B', body: 'y', optional: true },
  { id: 'c', title: 'C', body: 'z', kind: 'assignment', optional: true },
];
const course = (final: boolean): Course => ({ id: 'c1', slug: 'c1', title: 'Test course', summary: '', status: 'published', createdBy: null, createdAt: 0, updatedAt: 0, publishedAt: 0,
  body: { lessons: steps, quiz: [], passMark: 70, ...(final ? { final: { title: 'F', brief: 'b', criteria: ['x'] } } : {}) } } as Course);
const cp = (lessons: string[], finalApproved = false) => ({ lessons: Object.fromEntries(lessons.map((id) => [id, 1])), quiz: null, finalApproved }) as never;

must('only the required step is counted', completion(course(false), cp([])).lessonsTotal === 1);
must('done without the optional steps', completion(course(false), cp(['a'])).complete === true);
must('optional steps done alone do not finish it', completion(course(false), cp(['b', 'c'])).complete === false);
must('final assessment still needed', completion(course(true), cp(['a'])).complete === false && completion(course(true), cp(['a'], true)).complete === true);

let n = 0;
const v = validateCourseInput({ title: 'Test course', summary: '', body: { lessons: steps, quiz: [] } }, () => `x${++n}`);
must('saving keeps optional', v.ok && v.value.body.lessons.map((l) => !!l.optional).join() === 'false,true,true');
const w = validateCourseInput({ title: 'Test course', summary: '', body: { lessons: [{ id: 'a', title: 'A', body: 'x', optional: 'yes' }], quiz: [] } }, () => `x${++n}`);
must('only true counts as optional', w.ok && !w.value.body.lessons[0]!.optional);

// The seed has every certification step, all optional except where it is a plain lesson placed in a module.
const seeded = claudeFdeCourse().body.lessons;
const wanted = certificationSteps().map((x) => x.step);
must('seed has every certification step', wanted.every((s) => seeded.some((l) => l.id === s.id)));
must('every certification step is optional', wanted.every((s) => s.optional === true));
must('the two closing steps are assignments', ['cert-path-request', 'cert-path-proof'].every((id) => seeded.find((l) => l.id === id)?.kind === 'assignment'));
must('closing steps come last', seeded.slice(-2).map((l) => l.id).join() === 'cert-path-request,cert-path-proof');

// Bring an older course up to date: no certification steps, then the first version, then run twice.
const plain = seeded.filter((l) => !l.id.startsWith('cert-'));
const first = withCertifications(plain);
must('adds all steps to a course without them', first.added.length === wanted.length && first.updated.length === 0);
const old: CourseLesson[] = [...first.lessons.map((l) => (l.id === 'cert-free-claude-101' ? { id: l.id, title: l.title, body: 'old', section: l.section } : l)), { id: 'cert-path-overview', title: 'old', body: 'old', section: 'Module 10: Claude certifications (optional)' }]
  .filter((l) => l.id !== 'cert-path-request' && l.id !== 'cert-path-proof');
const up = withCertifications(old);
must('rewrites the old free step', up.updated.join() === 'cert-free-claude-101');
must('removes the retired step and adds the two assignments', up.removed.join() === 'cert-path-overview' && up.added.join() === 'cert-path-request,cert-path-proof');
const again = withCertifications(up.lessons);
must('a second run changes nothing', !again.added.length && !again.updated.length && !again.removed.length);
const shuffled = up.lessons.map((l) => Object.fromEntries(Object.entries(l).reverse()) as unknown as CourseLesson);
const sh = withCertifications(shuffled);
must('key order does not count as a change', !sh.added.length && !sh.updated.length && !sh.removed.length);
must('other steps untouched', plain.every((l) => JSON.stringify(up.lessons.find((x) => x.id === l.id)) === JSON.stringify(l)));
process.exit(bad ? 1 : 0);
