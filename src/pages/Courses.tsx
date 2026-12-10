// Course catalog (the learner's home), course home, lesson reader, course quiz and the profile page.
// The FDE Program is course 1: its card opens its own dashboard (#/fde), so nothing inside it changes.
import { dueLabel } from '../../shared/due';
import { utcDay } from '../../shared/insights';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FDE_COURSE, kindOf, type Course, type CourseLesson, type CourseQuestion, type Picked } from '../../shared/courses';
import type { CourseProgress, CourseQuizResult } from '../../shared/progress';
import { useApi } from '../lib/api';
import { roleOf, signOut, useAuth, type AuthUser } from '../lib/auth';
import { ask } from '../ui/confirm';
import { courseContents, coursePct, fdeLastAt, shortTitle, type CourseCard } from '../lib/people';
import { href } from '../lib/router';
import { nextAction, overall } from '../lib/stats';
import { actions, useProgress } from '../lib/store';
import { Badge, Button, EmptyState, LinkButton, PageHead, Progress, Rich, Skeleton, StatCard } from '../ui';
import { allAssignments, allExercises, allLessons } from '../content';
import { Icon } from '../ui/icons';
import { CourseCertificate, type MyCertificate } from './Certificates';
import { YouTubePlayer } from '../components/YouTubePlayer';
import { completion } from '../../shared/certificates';
import { SUBMISSION_LABEL, SUBMISSION_LIMITS, type SubmissionRecord } from '../../shared/submissions';

export { coursePct };
export type { CourseCard };

const STATUS_TONE = { draft: 'warn', published: 'ok', archived: undefined } as const;
const STATUS_LABEL = { draft: 'Draft', published: 'Published', archived: 'Archived' } as const;

function Problem({ error, what, link = { href: '#/', label: 'Back to Home' } }: { error: string; what: string; link?: { href: string; label: string } }) {
  return (
    <div className="card stack">
      <b>{error === 'not-found' ? `This ${what} does not exist or is not published yet.` : error}</b>
      <div><LinkButton href={link.href} size="sm">{link.label}</LinkButton></div>
    </div>
  );
}

/** Published courses for the menu. Loaded once per page load and shared by every caller. */
let menuCourses: Promise<CourseCard[]> | null = null;
const menuSubs = new Set<() => void>();
/** Call after a course is published, archived or renamed, so the menu shows the change without a refresh. */
export function refreshMenuCourses() { menuCourses = null; menuSubs.forEach((f) => f()); }
export function useMenuCourses(enabled: boolean): CourseCard[] {
  const [list, setList] = useState<CourseCard[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => { const f = () => setTick((t) => t + 1); menuSubs.add(f); return () => { menuSubs.delete(f); }; }, []);
  useEffect(() => {
    if (!enabled) return;
    menuCourses ??= fetch('/api/courses', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : { courses: [] }))
      .then((j) => ((j.courses ?? []) as CourseCard[]).filter((c) => c.status === 'published' && c.open !== false))
      .catch(() => { menuCourses = null; return []; });
    let live = true;
    void menuCourses.then((l) => live && setList(l));
    return () => { live = false; };
  }, [enabled, tick]);
  return list;
}

const FDE_FALLBACK: CourseCard = { id: 'fde', slug: 'fde', title: 'FDE Program', summary: 'AI assisted engineering with Claude Code.', status: 'published', builtin: true, lessons: null, questions: null, updatedAt: 0, publishedAt: 0 };
export const greeting = (name?: string) => {
  const h = new Date().getHours();
  const first = name?.split(' ')[0];
  return `${h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}${first ? `, ${first}` : ''}`;
};

interface MyDue { courseId: string; due: string; done: boolean }

/** One course in the grid. Every card has the same slots (chip and badges, title, summary, contents, progress, action), so a row lines up. */
function CourseTile({ c, pct, started, due, today }: { c: CourseCard; pct: number; started: boolean; due?: string; today: string }) {
  const d = due && pct < 100 ? dueLabel(due, today) : null;
  const title = c.builtin ? 'FDE Program' : shortTitle(c.title);
  return (
    <li>
      <a className="tcard lc-course" href={c.builtin ? '#/fde' : href('courses', c.slug)}>
        <div className="tcard-top">
          <span className={`tcard-ic ${c.builtin ? 'tone-blue' : 'tone-navy'}`} aria-hidden="true"><Icon name={c.builtin ? 'award' : 'book'} /></span>
          <span className="lc-badges">
            {c.status !== 'published' && <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge>}
            {pct === 100 && <Badge tone="ok">Done</Badge>}
            {c.assigned && pct < 100 && !d && <Badge tone="accent">Assigned to you</Badge>}
            {d && <Badge tone={d.tone}>{d.text}</Badge>}
          </span>
        </div>
        <h3 className="tcard-title" title={title}>{title}</h3>
        <p className="tcard-desc" title={c.summary || undefined}>{c.summary}</p>
        <div className="tcard-meta"><span>{c.builtin ? '9 modules, playground, assignments and a final' : courseContents(c)}</span></div>
        <div className="tcard-prog"><Progress value={pct} tone={pct === 100 ? 'ok' : undefined} /><span className="lc-pct">{pct === 100 ? 'Done' : pct ? `${pct}%` : 'Not started'}</span></div>
        <div className="tcard-foot"><span className="t-link lc-go">{pct === 100 ? 'Review' : started ? 'Continue' : 'Start'}<Icon name="arrow" size={16} /></span></div>
      </a>
    </li>
  );
}

type Filter = 'all' | 'progress' | 'fresh' | 'done' | 'draft' | 'archived';

/* ---------------- Catalog: the learner's home, and My learning for managers and admins ---------------- */
export function CatalogPage({ home = false }: { home?: boolean }) {
  const p = useProgress();
  const auth = useAuth();
  const admin = roleOf(auth.user) === 'admin';
  const res = useApi('/api/courses', (j) => (j.courses ?? []) as CourseCard[]);
  const dues = useApi('/api/due/mine', (j) => (j.due ?? []) as MyDue[]);
  const dueOf = new Map(dues.state === 'ok' ? dues.data.map((x) => [x.courseId, x.due]) : []);
  const today = utcDay(Date.now());
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const fde = overall(p).pct;

  // With no API (static hosting), the FDE course still works from this browser.
  const list: CourseCard[] = res.state === 'ok' ? res.data.filter((c) => c.open !== false) : [FDE_FALLBACK];
  const mine = (c: CourseCard) => (c.builtin ? fde : coursePct(c, p.courses[c.id]));
  const lastAt = (c: CourseCard) => {
    if (c.builtin) return fdeLastAt(p);
    const cp = p.courses[c.id];
    return cp ? Math.max(0, cp.quiz?.at ?? 0, ...Object.values(cp.lessons)) : 0;
  };
  const n = q.trim().toLowerCase();
  const shown = list.filter((c) => !n || c.title.toLowerCase().includes(n));
  const inProgress = shown.filter((c) => { const v = mine(c); return (v > 0 || lastAt(c) > 0) && v < 100; }).sort((a, b) => lastAt(b) - lastAt(a));
  const done = shown.filter((c) => mine(c) === 100);
  // Rail numbers describe all courses, not the search result.
  const railIn = list.filter((c) => { const v = mine(c); return (v > 0 || lastAt(c) > 0) && v < 100; }).length;
  const railDone = list.filter((c) => mine(c) === 100).length;
  const railFresh = list.length - railIn - railDone;
  // Not started: what was assigned to you first, soonest due date first.
  const fresh = shown.filter((c) => !inProgress.includes(c) && !done.includes(c))
    .sort((a, b) => Number(!!b.assigned) - Number(!!a.assigned) || (dueOf.get(a.id) ?? '9999').localeCompare(dueOf.get(b.id) ?? '9999'));

  // The one thing to do next: the course touched last, else the first one not started.
  const pick = inProgress[0] ?? fresh.find((c) => c.status === 'published');
  let hero: { title: string; step: string; href: string; pct: number; cta: string } | null = null;
  if (pick && !n) {
    const pct = mine(pick);
    if (pick.builtin) {
      const nx = nextAction(p);
      hero = { title: 'FDE Program', step: p.profile.done ? `${nx.verb}: ${nx.target}` : 'Answer three short questions and get your plan', href: p.profile.done ? nx.href : '#/fde', pct, cta: pct || p.profile.done ? 'Continue' : 'Start' };
    } else {
      const cp = p.courses[pick.id];
      const lessonsDone = cp ? Object.keys(cp.lessons).length : 0;
      const total = pick.lessons ?? 0;
      hero = {
        title: shortTitle(pick.title), href: href('courses', pick.slug), pct,
        step: lessonsDone >= total && pick.questions ? (cp?.quiz ? `Quiz: best ${cp.quiz.best} of ${cp.quiz.total}, not passed yet` : 'All lessons done. Take the quiz.') : `${lessonsDone} of ${total} lesson${total === 1 ? '' : 's'} done`,
        cta: lessonsDone ? 'Continue' : 'Start',
      };
    }
  }
  // One grid, in progress first, then not started, then completed (the order the sidebar uses). The chips filter it.
  const ordered = [...inProgress, ...fresh, ...done];
  const groups: { id: Filter; label: string; items: CourseCard[] }[] = [
    { id: 'all', label: 'All', items: ordered },
    { id: 'progress', label: 'In progress', items: inProgress },
    { id: 'fresh', label: 'Not started', items: fresh },
    { id: 'done', label: 'Completed', items: done },
    ...(admin ? [
      { id: 'draft' as const, label: 'Draft', items: ordered.filter((c) => c.status === 'draft') },
      { id: 'archived' as const, label: 'Archived', items: ordered.filter((c) => c.status === 'archived') },
    ] : []),
  ];
  const cur = groups.find((g) => g.id === filter) ?? groups[0]!;
  const started = (c: CourseCard) => inProgress.includes(c);

  const continueCard = hero && (
    <a className="continuecard lc-continue" href={hero.href}>
      <span className="cc-eyebrow">{inProgress.length ? 'Continue where you left off' : 'Suggested first course'}</span>
      <span className="cc-title">{hero.title}</span>
      <span className="cc-step">{hero.step}</span>
      <span className="cc-foot">
        <span className="cc-bar"><Progress value={hero.pct} /></span>
        <span className="cc-pct">{hero.pct}%</span>
        <span className="btn primary">{hero.cta}<Icon name="arrow" size={16} /></span>
      </span>
    </a>
  );

  const courses = (
    <section className="lc-catalog" aria-label="Courses">
      {list.length > 0 && (
        <div className="lc-toolbar">
          <input className="input catq" type="search" placeholder="Search courses" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search courses" />
          <div className="lc-chips" role="group" aria-label="Show">
            {groups.map((g) => (
              <button key={g.id} type="button" className="lc-chip" aria-pressed={cur.id === g.id} disabled={g.id !== 'all' && g.items.length === 0 && cur.id !== g.id} onClick={() => setFilter(g.id)}>
                {g.label}<span className="count">{g.items.length}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {admin && <p className="t-meta lc-adminnote">Admins also see drafts and archived courses.</p>}
      {res.state === 'loading' && <div role="status" aria-label="Loading courses"><ul className="tcards">{[0, 1, 2].map((i) => <li key={i} className="tcard"><Skeleton lines={4} /></li>)}</ul></div>}
      {cur.items.length > 0 && (
        <ul className="tcards">{cur.items.map((c) => <CourseTile key={c.id} c={c} pct={mine(c)} started={started(c)} due={dueOf.get(c.id)} today={today} />)}</ul>
      )}
      {res.state === 'ok' && (shown.length === 0 || cur.items.length === 0) && <EmptyState title={q.trim() ? `No course matches "${q}".` : 'No courses in this view.'} />}
    </section>
  );

  // Home: the continue card leads the main column; progress numbers and the FDE path sit in a right rail from 1200 px.
  const fdeOn = list.some((c) => c.builtin);
  const rail = home && (
    <aside className="lc-rail" aria-label="Your progress">
      <div className="lc-stats">
        <StatCard label="In progress" value={railIn} tone="blue" icon="play" />
        <StatCard label="Completed" value={railDone} tone="green" icon="check" />
        <StatCard label="Not started yet" value={railFresh} tone="navy" icon="book" />
      </div>
      {fdeOn && <FdeSteps />}
    </aside>
  );

  return (
    <div className="stack page-gap">
      <PageHead kicker="Concretio Academy" title={home ? greeting(auth.user?.name) : 'My learning'}>
        {home ? 'Pick up where you left off, or start something new.' : 'Every course open to you, with your progress.'}
      </PageHead>
      {res.state === 'error' && <p className="muted">Could not load the full list: {res.error} Showing the FDE Program only.</p>}
      {home ? (
        <div className="lc-home">
          <div className="lc-main">{continueCard}{courses}</div>
          {rail}
        </div>
      ) : <>{continueCard}{courses}</>}
    </div>
  );
}

/** The FDE Program in three steps (Learn, Practice, Prove), the same numbers as its Overview. */
function FdeSteps() {
  const p = useProgress();
  const o = overall(p);
  const next = nextAction(p);
  const steps = [
    ['Learn', '#/path', `${o.lessons}/${allLessons.length} lessons done`, o.lessons === allLessons.length],
    ['Practice', '#/playground', `${o.exercises}/${allExercises.length} exercises, ${o.assigns}/${allAssignments.length} assignments`, o.assigns === allAssignments.length && o.exercises === allExercises.length],
    ['Prove', '#/final', p.final?.passed ? 'Final assessment passed' : 'Final assessment pending', !!p.final?.passed],
  ] as const;
  return (
    <section className="card lc-steps" aria-labelledby="lc-steps-h">
      <div><h2 id="lc-steps-h" className="t-section">Your journey</h2><span className="t-meta">FDE Program</span></div>
      <ol>
        {steps.map(([label, to, sub, ok], i) => (
          <li key={label} className={ok ? 'done' : next.step === label ? 'now' : ''}>
            <a href={to}>
              <span className="lc-step-n" aria-hidden="true">{ok ? <Icon name="check" size={14} /> : i + 1}</span>
              <span className="lc-step-t"><b>{label}</b><span className="t-meta">{sub}</span></span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ---------------- One course: home, lesson, quiz ---------------- */
export function CoursePage({ slug, part, sub }: { slug: string; part?: string; sub?: string }) {
  const res = useApi(`/api/courses/${encodeURIComponent(slug)}`, (j) => j.course as Course);
  // replace, not assign: Back from the FDE Program must not land on this redirect again.
  useEffect(() => { if (slug === 'fde') window.location.replace('#/fde'); }, [slug]);
  if (res.state === 'loading') return <div role="status" aria-label="Loading the course"><Skeleton lines={5} /></div>;
  if (res.state === 'error') return <Problem error={res.error} what="course" link={{ href: href('courses'), label: 'Back to courses' }} />;
  const c = res.data;
  if (!c.body) return null; // FDE: redirected above
  if (part === 'lesson' && sub) return <LessonView c={c} lessonId={sub} />;
  if (part === 'quiz') return <QuizView c={c} />;
  if (part === 'final') return <FinalView c={c} />;
  if (part === 'certificate') return <CourseCertificate c={c} />;
  return <CourseHome c={c} />;
}

/** The trail above a course page: Courses, then the course itself on its lesson and quiz pages. */
const courseTrail = (c: Course, inside: boolean) => [{ label: 'Courses', href: href('courses') }, ...(inside ? [{ label: c.title, href: href('courses', c.slug) }] : [])];

/** An admin looking at a draft is previewing it: the way to the editor sits with the page actions. Everyone else, and published courses, get no extra link. */
const editorLink = (c: Course, admin: boolean) => (admin && c.status === 'draft' ? <LinkButton size="sm" href={href('build', c.slug)}><Icon name="pencil" size={15} />Back to editor</LinkButton> : undefined);

function CourseHome({ c }: { c: Course }) {
  const p = useProgress();
  const admin = roleOf(useAuth().user) === 'admin';
  const cp = p.courses[c.id];
  const body = c.body!;
  const ids = body.lessons.map((l) => l.id);
  const pct = coursePct({ lessons: ids.length, questions: body.quiz.length, final: !!body.final }, cp, ids);
  const stepDone = (l: CourseLesson) => (kindOf(l) === 'quiz' ? !!cp?.quizzes?.[l.id]?.passed : !!cp?.lessons[l.id]);
  const next = body.lessons.find((l) => !stepDone(l));
  const comp = completion(c, cp);
  // With every lesson done, the final quiz is the next step (the same case as the "Take the quiz" action).
  const quizNext = !next && body.quiz.length > 0 && !cp?.quiz?.passed && c.status === 'published';
  const finalNext = !next && !quizNext && !!body.final && !cp?.finalApproved && c.status === 'published';
  return (
    <div className="stack page-gap">
      <PageHead kicker={c.status === 'published' ? 'Course' : STATUS_LABEL[c.status]} title={c.title} trail={courseTrail(c, false)}
        actions={admin && <LinkButton size="sm" href={href('build', c.slug)}><Icon name="pencil" size={15} />Edit course</LinkButton>}>{c.summary}</PageHead>
      {(c.status === 'archived' || c.status === 'draft') && (
        <div className="lc-notices">
          {c.status === 'archived' && <div className="card notice">This course is archived. You can still read it, but the quiz is closed.</div>}
          {c.status === 'draft' && <div className="card notice">Draft: only admins can see this course.</div>}
        </div>
      )}
      <div className="lc-coursepage">
        <section className="card lc-sum" aria-label="Your progress">
          <div className="lc-sum-main">
            <div className="lc-sum-head"><b className="lc-sum-pct">{pct}%</b> <span className="lc-sum-lbl">complete</span></div>
            <Progress value={pct} tone={pct === 100 ? 'ok' : undefined} />
            {comp.lessonsTotal > 0 && <span className="t-meta">{comp.lessonsDone} of {comp.lessonsTotal} lessons done</span>}
            {body.final && !comp.complete && <p className="t-meta">{c.reviewerName ? `${c.reviewerName} reviews` : 'A reviewer checks'} the final assessment. The course is complete once it is approved.</p>}
            {comp.complete && body.final && <p className="t-meta">Final assessment approved. This course is complete.</p>}
          </div>
          <div className="lc-sum-act">
            {next ? <LinkButton variant="primary" href={href('courses', c.slug, 'lesson', next.id)}>{cp && Object.keys(cp.lessons).length ? 'Continue' : 'Start'}: {next.title}</LinkButton>
              : body.quiz.length && !cp?.quiz?.passed && c.status === 'published' ? <LinkButton variant="primary" href={href('courses', c.slug, 'quiz')}>Take the quiz</LinkButton>
              : body.final && !cp?.finalApproved && c.status === 'published' ? <LinkButton variant="primary" href={href('courses', c.slug, 'final')}>{FinalStatus.label(c)}</LinkButton>
              : comp.complete && c.status === 'published' ? <LinkButton variant="primary" href={href('courses', c.slug, 'certificate')}><Icon name="award" size={16} />Get your certificate</LinkButton>
              : <Badge tone="ok">All lessons done</Badge>}
          </div>
        </section>
        <ol className="lc-lessons">
          {body.lessons.map((l, i) => {
            const done = stepDone(l);
            const k = kindOf(l);
            const qr = k === 'quiz' ? cp?.quizzes?.[l.id] : undefined;
            const note = k === 'quiz' ? (qr ? `Best ${qr.best} of ${qr.total}${qr.passed ? ', passed' : ''}` : `Quiz, ${l.questions?.length ?? 0} question${l.questions?.length === 1 ? '' : 's'}`)
              : k === 'assignment' ? (done ? 'Handed in' : 'Assignment') : done ? 'Done' : '';
            const now = next?.id === l.id;
            return (
              <li key={l.id} className={`lc-ll${k !== 'lesson' ? ` ll-${k}` : ''}${done ? ' done' : ''}${now ? ' now' : ''}`}>
                {l.section && l.section !== body.lessons[i - 1]?.section && <div className="lc-ll-sec">{l.section}</div>}
                <a href={href('courses', c.slug, 'lesson', l.id)} aria-current={now ? 'step' : undefined}>
                  <span className="lc-ll-n" aria-hidden="true">{done ? <Icon name="check" size={16} /> : k === 'quiz' ? <Icon name="help" size={16} /> : k === 'assignment' ? <Icon name="pencil" size={15} /> : i + 1}</span>
                  <span className="lc-ll-t">{l.title}</span>
                  <span className="lc-ll-s">{note && (done ? <Badge tone="ok">{note}</Badge> : <span className="t-meta">{note}</span>)}</span>
                  <span className="lc-ll-go" aria-hidden="true"><Icon name="arrow" size={16} /></span>
                </a>
              </li>
            );
          })}
          {body.quiz.length > 0 && (
            <li className={`lc-ll lc-final${cp?.quiz?.passed ? ' done' : ''}${quizNext ? ' now' : ''}`}>
              <a href={href('courses', c.slug, 'quiz')} aria-current={quizNext ? 'step' : undefined}>
                <span className="lc-ll-n" aria-hidden="true">{cp?.quiz?.passed ? <Icon name="check" size={16} /> : <Icon name="help" size={16} />}</span>
                <span className="lc-ll-t">Quiz: {body.quiz.length} question{body.quiz.length === 1 ? '' : 's'}, pass mark {body.passMark}%</span>
                <span className="lc-ll-s">{cp?.quiz && (cp.quiz.passed ? <Badge tone="ok">{`Best ${cp.quiz.best} of ${cp.quiz.total}, passed`}</Badge> : <span className="t-meta">{`Best ${cp.quiz.best} of ${cp.quiz.total}`}</span>)}</span>
                <span className="lc-ll-go" aria-hidden="true"><Icon name="arrow" size={16} /></span>
              </a>
            </li>
          )}
          {body.final && (
            <li className={`lc-ll ll-assignment lc-final${cp?.finalApproved ? ' done' : ''}${finalNext ? ' now' : ''}`}>
              <a href={href('courses', c.slug, 'final')} aria-current={finalNext ? 'step' : undefined}>
                <span className="lc-ll-n" aria-hidden="true">{cp?.finalApproved ? <Icon name="check" size={16} /> : <Icon name="award" size={15} />}</span>
                <span className="lc-ll-t">Final assessment: {body.final.title}</span>
                <span className="lc-ll-s">{cp?.finalApproved ? <Badge tone="ok">Approved</Badge> : <span className="t-meta">{'Reviewed by ' + (c.reviewerName ?? 'a reviewer')}</span>}</span>
                <span className="lc-ll-go" aria-hidden="true"><Icon name="arrow" size={16} /></span>
              </a>
            </li>
          )}
        </ol>
      </div>
    </div>
  );
}

function LessonView({ c, lessonId }: { c: Course; lessonId: string }) {
  const p = useProgress();
  const auth = useAuth();
  const lessons = c.body!.lessons;
  const i = lessons.findIndex((l) => l.id === lessonId);
  if (i < 0) return <Problem error="not-found" what="lesson" link={{ href: href('courses', c.slug), label: 'Back to the course' }} />;
  const l = lessons[i]!;
  const k = kindOf(l);
  const cp = p.courses[c.id];
  const done = k === 'quiz' ? !!cp?.quizzes?.[l.id]?.passed : !!cp?.lessons[l.id];
  const prev = lessons[i - 1], next = lessons[i + 1];
  const quiz = c.body!.quiz.length > 0;
  const kicker = k === 'quiz' ? 'Quiz' : k === 'assignment' ? 'Assignment' : `Lesson ${i + 1}`;
  return (
    <div className="stack">
      <PageHead kicker={kicker} title={l.title} trail={courseTrail(c, true)} actions={editorLink(c, roleOf(auth.user) === 'admin')} />
      {l.video && <YouTubePlayer url={l.video} title={l.title} />}
      {k === 'lesson' && (l.body.trim() || !l.video) && <article className="card">{l.body.trim() ? <Rich md={l.body} /> : <p className="muted">This lesson has no text yet.</p>}</article>}
      {k !== 'lesson' && l.body.trim() && <article className="card">{<Rich md={l.body} />}</article>}
      {k === 'quiz' && (
        <QuizBox key={l.id} questions={l.questions ?? []} passMark={l.passMark ?? 70} open={c.status === 'published'} closedText={`This course is ${c.status}, so the quiz is closed.`}
          url={`/api/courses/${encodeURIComponent(c.slug)}/lessons/${encodeURIComponent(l.id)}/quiz`} best={cp?.quizzes?.[l.id]}
          onGraded={(j) => actions.setCourseProgress(c.id, j.progress, `Quiz ${j.score}/${j.total}: ${l.title}`)}
          extra={() => next && <LinkButton variant="primary" href={href('courses', c.slug, 'lesson', next.id)}>Next: {next.title}</LinkButton>} />
      )}
      {k === 'assignment' && <AssignmentBox c={c} l={l} />}
      <div className="row lessonnav">
        {prev ? <LinkButton href={href('courses', c.slug, 'lesson', prev.id)}>Previous</LinkButton> : <LinkButton href={href('courses', c.slug)}>Course home</LinkButton>}
        <span className="grow" />
        {done ? <Badge tone="ok">{k === 'quiz' ? 'Passed' : k === 'assignment' ? 'Handed in' : 'Done'}</Badge>
          : k === 'lesson' && auth.status === 'user' && <Button variant="primary" onClick={() => actions.markCourseLesson(c.id, l.id, l.title)}>Mark as done</Button>}
        {next ? <LinkButton href={href('courses', c.slug, 'lesson', next.id)}>{kindOf(next) === 'quiz' ? 'Next: quiz' : kindOf(next) === 'assignment' ? 'Next: assignment' : 'Next lesson'}</LinkButton>
          : quiz ? <LinkButton href={href('courses', c.slug, 'quiz')}>Go to the quiz</LinkButton>
          : <LinkButton href={href('courses', c.slug)}>Back to course</LinkButton>}
      </div>
    </div>
  );
}

interface Graded { score: number; total: number; passMark: number; passed: boolean; results: boolean[]; key?: number[][] | null; progress: CourseProgress }
const answered = (a: Picked) => (Array.isArray(a) ? a.length > 0 : a >= 0);

/**
 * Questions marked by the server: the final quiz of a course, or a quiz among its lessons. A question with several
 * right options ("select all that apply") takes several picks and is right only when exactly those are picked.
 */
function QuizBox({ questions, passMark, url, open, closedText, best, onGraded, extra }: {
  questions: CourseQuestion[]; passMark: number; url: string; open: boolean; closedText: string; best?: CourseQuizResult | null;
  onGraded: (g: Graded) => void; extra?: (g: Graded) => ReactNode;
}) {
  const blank = () => questions.map((q): Picked => (q.multi ? [] : -1));
  const [answers, setAnswers] = useState<Picked[]>(blank);
  const [result, setResult] = useState<Graded | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const top = useRef<HTMLDivElement>(null);
  if (!questions.length) return <div className="card notice">This quiz has no questions yet.</div>;
  const left = answers.filter((a) => !answered(a)).length;
  const pick = (qi: number, oi: number) => setAnswers((all) => all.map((a, k) => {
    if (k !== qi) return a;
    if (!questions[qi]!.multi) return oi;
    const list = a as number[];
    return list.includes(oi) ? list.filter((x) => x !== oi) : [...list, oi];
  }));
  const isPicked = (a: Picked, oi: number) => (Array.isArray(a) ? a.includes(oi) : a === oi);

  const submit = async () => {
    setBusy(true); setErr('');
    try {
      const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error || `Could not submit (${r.status})`); return; }
      setResult(j as Graded);
      onGraded(j as Graded);
      top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch { setErr('The server is not reachable. Your answers are still here; try again.'); }
    finally { setBusy(false); }
  };
  const retry = () => { setResult(null); setAnswers(blank()); };

  return (
    <div className="stack quizbox" ref={top}>
      <p className="muted">{questions.length} question{questions.length === 1 ? '' : 's'}. You pass with {passMark}% or more. Your answers are marked by the server.{best && !result ? ` Your best so far: ${best.best} of ${best.total}${best.passed ? ' (passed)' : ''}, ${best.attempts} attempt${best.attempts === 1 ? '' : 's'}.` : ''}</p>
      {!open && <div className="card notice">{closedText}</div>}
      {result && (
        <div className={`card quizresult ${result.passed ? 'pass' : 'fail'}`} role="status">
          <b>{result.passed ? 'Passed' : 'Not passed yet'}: {result.score} of {result.total} ({Math.round((result.score / result.total) * 100)}%)</b>
          <span className="muted">{result.passed ? 'Well done. Your result is saved.' : `You need ${result.passMark}%. Read the lessons again and retry. The right answers show once you pass.`}</span>
          <div className="row">{extra?.(result)}<Button onClick={retry}>Try again</Button></div>
        </div>
      )}
      {questions.map((q, qi) => (
        <div key={q.id} role="group" aria-labelledby={`q-${q.id}`} className="card quizq">
          <p id={`q-${q.id}`} className="quizqh"><b>{qi + 1}. {q.q}</b>{result && <span className={result.results[qi] ? 'qok' : 'qbad'}>{result.results[qi] ? 'Right' : 'Wrong'}</span>}</p>
          {q.multi && <span className="muted small quizmulti">Select all that apply</span>}
          {q.options.map((o, oi) => {
            const on = isPicked(answers[qi]!, oi);
            const missed = !!result && !result.results[qi] && !on && !!result.key?.[qi]?.includes(oi);
            return (
              <button key={oi} type="button" disabled={!!result || !open}
                className={`opt${q.multi ? ' multi' : ''}${on ? ' sel' : ''}${result && on ? (result.results[qi] ? ' right' : ' wrong') : ''}${missed ? ' answer' : ''}`}
                role={q.multi ? 'checkbox' : undefined} aria-checked={q.multi ? on : undefined} aria-pressed={q.multi ? undefined : on}
                onClick={() => pick(qi, oi)}>{q.multi && <span className="optbox" aria-hidden="true">{on && <Icon name="check" size={13} />}</span>}{o}{missed && <span className="opt-tag">Right answer</span>}</button>
            );
          })}
        </div>
      ))}
      {!result && open && (
        <div className="row">
          <Button variant="primary" disabled={busy || left > 0} onClick={() => void submit()}>{busy ? 'Marking...' : 'Submit answers'}</Button>
          {left > 0 && <span className="muted">{left} question{left === 1 ? '' : 's'} left to answer</span>}
          {err && <span className="warnText" role="alert">{err}</span>}
        </div>
      )}
    </div>
  );
}

function QuizView({ c }: { c: Course }) {
  const p = useProgress();
  const admin = roleOf(useAuth().user) === 'admin';
  const quiz = c.body!.quiz;
  if (!quiz.length) return <Problem error="This course has no quiz." what="quiz" link={{ href: href('courses', c.slug), label: 'Back to the course' }} />;
  const last = c.body!.lessons[c.body!.lessons.length - 1];
  return (
    <div className="stack">
      <PageHead kicker="Quiz" title={c.title} trail={courseTrail(c, true)}
        actions={editorLink(c, admin) ?? (last ? <LinkButton size="sm" href={href('courses', c.slug, 'lesson', last.id)}><Icon name="chevronLeft" size={15} />Back to last lesson</LinkButton> : undefined)} />
      <QuizBox questions={quiz} passMark={c.body!.passMark} open={c.status === 'published'} closedText={`This course is ${c.status}, so the quiz is closed.`}
        url={`/api/courses/${encodeURIComponent(c.slug)}/quiz`} best={p.courses[c.id]?.quiz}
        onGraded={(j) => { if (j.progress?.quiz) actions.setCourseQuiz(c.id, j.progress.quiz, c.title, j.score, j.total); }}
        extra={(r) => (
          <>
            {r.passed && completion(c, p.courses[c.id]).complete && <LinkButton variant="primary" href={href('courses', c.slug, 'certificate')}><Icon name="award" size={16} />Get your certificate</LinkButton>}
            <LinkButton href={href('courses', c.slug)}>Course home</LinkButton>
          </>
        )} />
    </div>
  );
}

type MySubmission = SubmissionRecord & { reviewer: string | null };

const FinalStatus = {
  label: (c: Course) => (c.body?.final ? `Final assessment: ${c.body.final.title}` : 'Final assessment'),
};

/** The final assessment of a course: the brief, what the reviewer looks for, and the hand-in. Opens once the steps are done. */
function FinalView({ c }: { c: Course }) {
  const p = useProgress();
  const f = c.body!.final;
  if (!f) return <Problem error="This course has no final assessment." what="final assessment" />;
  const done = completion(c, p.courses[c.id]);
  const left = [done.lessonsDone < done.lessonsTotal && `${done.lessonsTotal - done.lessonsDone} step${done.lessonsTotal - done.lessonsDone === 1 ? '' : 's'} to finish`, done.quizNeeded && !done.quizPassed && 'the final quiz to pass'].filter(Boolean).join(' and ');
  return (
    <div className="stack">
      <PageHead kicker="Final assessment" title={f.title} trail={courseTrail(c, true)}>{c.reviewerName ? `Reviewed by ${c.reviewerName}. ` : ''}The course is complete once your hand-in is approved.</PageHead>
      <article className="card stack"><Rich md={f.brief} />
        {f.criteria.length > 0 && <div><b>What the reviewer looks for</b><ul>{f.criteria.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      </article>
      <AssignmentBox c={c} l={{ id: 'final', title: f.title }} final locked={left ? `Finish the course first: ${left}.` : null} />
      <div className="row">
        <LinkButton href={href('courses', c.slug)}>Course home</LinkButton>
        {done.complete && c.status === 'published' && <LinkButton variant="primary" href={href('courses', c.slug, 'certificate')}><Icon name="award" size={16} />Get your certificate</LinkButton>}
      </div>
    </div>
  );
}

/** Where the learner hands in an assignment step or the final assessment (a written answer, a link, or both) and sees the review. */
function AssignmentBox({ c, l, final = false, locked = null }: { c: Course; l: { id: string; title: string }; final?: boolean; locked?: string | null }) {
  const auth = useAuth();
  const url = final ? `/api/courses/${encodeURIComponent(c.slug)}/final/submission` : `/api/courses/${encodeURIComponent(c.slug)}/lessons/${encodeURIComponent(l.id)}/submission`;
  const mine = useApi(url, (j) => (j.submission ?? null) as MySubmission | null);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const sub = mine.state === 'ok' ? mine.data : null;
  useEffect(() => { if (sub) { setText(sub.text); setLink(sub.link ?? ''); } }, [sub?.submittedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (auth.status !== 'user') return <div className="card notice">Sign in to hand in this assignment.</div>;
  if (mine.state === 'loading') return <div className="card" role="status" aria-label="Loading your hand-in"><Skeleton lines={3} /></div>;
  if (mine.state === 'error') return <div className="card notice">{mine.error}</div>;
  const open = c.status === 'published' && !locked;
  const showForm = open && (!sub || editing) && sub?.status !== 'reviewed';
  const who = c.reviewerName ? c.reviewerName : 'A reviewer';

  const send = async () => {
    setBusy(true); setErr('');
    try {
      const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, link }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error || `Could not hand in (${r.status})`); return; }
      if (j.progress) actions.setCourseProgress(c.id, j.progress, `Handed in: ${l.title}`);
      setEditing(false); mine.reload();
    } catch { setErr('The server is not reachable. Your answer is still here; try again.'); }
    finally { setBusy(false); }
  };

  return (
    <section className="card stack asg" aria-labelledby={`asg-${l.id}`}>
      <div className="row"><h2 id={`asg-${l.id}`} className="grow">Your hand-in</h2>{sub && <Badge tone={sub.status === 'reviewed' ? 'ok' : sub.status === 'redo' ? 'warn' : undefined}>{final && sub.status === 'reviewed' ? 'Approved' : SUBMISSION_LABEL[sub.status]}</Badge>}</div>
      {final && sub?.status === 'reviewed' && <p className="asg-feedback reviewed"><b>Approved.</b> This course is complete.</p>}
      {locked && !sub && <p className="muted">{locked}</p>}
      {sub?.feedback && (
        <div className={`asg-feedback ${sub.status}`}>
          <b>{sub.status === 'redo' ? 'What to change' : 'Feedback'}{sub.reviewer ? ` from ${sub.reviewer}` : ''}</b>
          <p>{sub.feedback}</p>
        </div>
      )}
      {sub && !showForm && (
        <div className="stack asg-answer">
          {sub.text && <p className="asg-text">{sub.text}</p>}
          {sub.link && <a href={sub.link} target="_blank" rel="noreferrer">{sub.link}</a>}
          <span className="muted small">Handed in {new Date(sub.submittedAt).toLocaleString()}{sub.attempts > 1 ? `, attempt ${sub.attempts}` : ''}.</span>
          {open && sub.status !== 'reviewed' && <div><Button variant={sub.status === 'redo' ? 'primary' : undefined} onClick={() => setEditing(true)}>{sub.status === 'redo' ? 'Hand in again' : 'Change my answer'}</Button></div>}
        </div>
      )}
      {c.status !== 'published' && !sub && <p className="muted">This course is {c.status}, so hand-ins are closed.</p>}
      {showForm && (
        <div className="stack">
          <label className="stack"><span className="small"><b>Your answer</b></span>
            <textarea className="bld-text" rows={7} value={text} maxLength={SUBMISSION_LIMITS.text} onChange={(e) => setText(e.target.value)} placeholder="Write your answer here" /></label>
          <label className="stack"><span className="small"><b>Link</b> <span className="muted">(optional) a document, repository or recording</span></span>
            <input className="input" type="url" inputMode="url" value={link} maxLength={SUBMISSION_LIMITS.link} onChange={(e) => setLink(e.target.value)} placeholder="https://..." /></label>
          <div className="row">
            <Button variant="primary" disabled={busy || (!text.trim() && !link.trim())} onClick={() => void send()}>{busy ? 'Handing in...' : sub ? 'Hand in again' : 'Hand in'}</Button>
            {editing && <Button variant="ghost" onClick={() => { setEditing(false); setErr(''); }}>Cancel</Button>}
            <span className="muted small">{who} reviews it and you get a notification.{final ? ' The course is complete once it is approved.' : ''}</span>
            {err && <span className="warnText" role="alert">{err}</span>}
          </div>
        </div>
      )}
    </section>
  );
}

/* ---------------- Profile ---------------- */
interface ProfileData { user: AuthUser; joined: number; manager: { name: string; email: string } | null; reports: number; signIn: 'google' | 'password' }
const ROLE_TEXT = {
  admin: ['Admin', 'You manage members, roles, teams and courses.'],
  manager: ['Manager', 'You follow the progress of the people who report to you.'],
  learner: ['Learner', 'You take courses and track your own progress.'],
} as const;

export function ProfilePage() {
  const p = useProgress();
  const res = useApi('/api/profile', (j) => j as ProfileData);
  const courses = useApi('/api/courses', (j) => ((j.courses ?? []) as CourseCard[]).filter((c) => c.open !== false));
  const certs = useApi('/api/certificates/mine', (j) => (j.certificates ?? []) as MyCertificate[]);
  const [cq, setCq] = useState('');
  const [qc, setQc] = useState('');
  if (res.state === 'loading') return <div role="status" aria-label="Loading your profile"><Skeleton lines={5} /></div>;
  if (res.state === 'error') return <div className="card stack"><b>{res.error}</b><div><LinkButton href="#/login" size="sm">Account and sign in</LinkButton></div></div>;
  const { user: u, joined, manager, reports, signIn } = res.data;
  const role = roleOf(u);
  const started = courses.state === 'ok' ? courses.data.filter((c) => c.builtin || p.courses[c.id]) : [];
  const has = (q: string, ...t: string[]) => !q.trim() || t.some((x) => x.toLowerCase().includes(q.trim().toLowerCase()));
  const mine = started.filter((c) => has(cq, c.title));
  const myCerts = certs.state === 'ok' ? certs.data.filter((c) => has(qc, c.course, c.id)) : [];
  return (
    <div className="stack">
      <PageHead kicker="My profile" title={u.name} />
      <div className="grid c2 profgrid">
        <div className="card stack profcard">
          <div className="row"><span className="avatar big" aria-hidden="true">{(u.name || u.email)[0]!.toUpperCase()}</span><div><b>{u.name}</b><div className="muted">{u.email}</div></div></div>
          <dl className="kv">
            <dt>Role</dt><dd><Badge tone="accent">{ROLE_TEXT[role][0]}</Badge> <span className="muted">{ROLE_TEXT[role][1]}</span></dd>
            <dt>Reports to</dt><dd>{manager ? <>{manager.name} <span className="muted">({manager.email})</span></> : <span className="muted">No manager set</span>}</dd>
            {role !== 'learner' && <><dt>Direct reports</dt><dd>{reports} {reports > 0 && <a href={role === 'admin' ? '#/team' : '#/'}>View team</a>}</dd></>}
            <dt>Member since</dt><dd>{joined ? new Date(joined).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Unknown'}</dd>
            <dt>Signs in with</dt><dd>{signIn === 'google' ? 'Google' : 'Email and password'}</dd>
          </dl>
          <div className="row"><Button size="sm" onClick={async () => { if (!(await ask({ title: 'Sign out?', body: 'You will need to sign in again to continue your courses. Your progress is saved.', confirmLabel: 'Sign out', tone: 'primary', cancelFirst: true }))) return; await signOut(); window.location.hash = '/'; }}>Sign out</Button></div>
          <p className="muted small">Only an admin can change your role or manager.</p>
        </div>
        <div className="card stack">
          <b>Courses I started</b>
          {started.length > 0 && <input className="input catq" type="search" placeholder="Search my courses" value={cq} onChange={(e) => setCq(e.target.value)} aria-label="Search my courses" />}
          {courses.state === 'loading' && <div role="status" aria-label="Loading"><Skeleton lines={2} /></div>}
          {courses.state === 'ok' && mine.length === 0 && <span className="muted">{started.length === 0 ? 'None yet.' : 'No course matches.'}</span>}
          {mine.map((c) => {
            const pct = c.builtin ? overall(p).pct : coursePct(c, p.courses[c.id]);
            return (
              <a key={c.id} className="mycourse" href={c.builtin ? '#/fde' : href('courses', c.slug)}>
                <span>{c.title}</span>
                <div className="cc-prog"><Progress value={pct} tone={pct === 100 ? 'ok' : undefined} /><span>{pct}%</span></div>
              </a>
            );
          })}
          <LinkButton href="#/courses" size="sm">Browse all courses</LinkButton>
        </div>
        <div className="card stack">
          <b>My certificates</b>
          {certs.state === 'ok' && certs.data.length > 0 && <input className="input catq" type="search" placeholder="Search my certificates" value={qc} onChange={(e) => setQc(e.target.value)} aria-label="Search my certificates" />}
          {certs.state === 'ok' && certs.data.length === 0 && <span className="muted">None yet. Finish every lesson of a course and pass its quiz to earn one.</span>}
          {certs.state === 'ok' && certs.data.length > 0 && myCerts.length === 0 && <span className="muted">No certificate matches.</span>}
          {myCerts.map((c) => (
            <a key={c.id} className="mycourse mycert" href={c.courseId === FDE_COURSE.id ? href('certificate', 'final') : c.slug ? href('courses', c.slug, 'certificate') : href('verify', c.id)}>
              <span className="mycert-name"><Icon name="award" size={16} /> {c.course}</span>
              <span className="row small"><span className="certcode">{c.id}</span>{c.status === 'revoked' && <Badge tone="warn">Revoked</Badge>}</span>
            </a>
          ))}
          <span className="muted small">Salesforce level certificates are on the FDE progress page.</span>
        </div>
      </div>
    </div>
  );
}
