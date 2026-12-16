// Course catalog (the learner's home), course home, lesson reader, course quiz and the profile page.
// The FDE Program is course 1: its card opens its own dashboard (#/fde), so nothing inside it changes.
import { dueLabel } from '../../shared/due';
import { utcDay } from '../../shared/insights';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FDE_COURSE, kindOf, type Course, type CourseLesson, type CourseQuestion, type Picked } from '../../shared/courses';
import type { CourseProgress, CourseQuizResult } from '../../shared/progress';
import { useApi } from '../lib/api';
import { roleOf, signOut, useAuth, type AuthUser } from '../lib/auth';
import { courseContents, coursePct, fdeLastAt, shortTitle, type CourseCard } from '../lib/people';
import { href } from '../lib/router';
import { toneOf } from '../lib/tone';
import { nextAction, overall } from '../lib/stats';
import { actions, useProgress } from '../lib/store';
import { Badge, Button, Crumbs, LinkButton, PageHead, Progress, Rich } from '../ui';
import { Icon } from '../ui/icons';
import { CourseCertificate, type MyCertificate } from './Certificates';
import { YouTubePlayer } from '../components/YouTubePlayer';
import { completion } from '../../shared/certificates';
import { SUBMISSION_LABEL, SUBMISSION_LIMITS, type SubmissionRecord } from '../../shared/submissions';

export { coursePct };
export type { CourseCard };

const STATUS_TONE = { draft: 'warn', published: 'ok', archived: undefined } as const;
const STATUS_LABEL = { draft: 'Draft', published: 'Published', archived: 'Archived' } as const;

function Problem({ error, what, back = { href: '#/', label: 'Back to Home' } }: { error: string; what: string; back?: { href: string; label: string } }) {
  return (
    <div className="card stack">
      <b>{error === 'not-found' ? `This ${what} does not exist or is not published yet.` : error}</b>
      <div><LinkButton href={back.href} size="sm">{back.label}</LinkButton></div>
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

function CourseTile({ c, pct, i, due, today }: { c: CourseCard; pct: number; i: number; due?: string; today: string }) {
  const d = due && pct < 100 ? dueLabel(due, today) : null;
  return (
    <a className={`card click coursecard tone-${toneOf(c.slug)}`} href={c.builtin ? '#/fde' : href('courses', c.slug)} style={{ ['--i' as string]: i }}>
      <div className="cc-cover">
        {c.cover ? <img src={c.cover} alt="" loading="lazy" decoding="async" /> : <span className="cc-glyph" aria-hidden="true">{c.builtin ? <Icon name="award" size={26} /> : shortTitle(c.title).trim().charAt(0).toUpperCase()}</span>}
        <div className="cc-flags">
          {c.status !== 'published' && <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge>}
          {pct === 100 && <Badge tone="ok">Done</Badge>}
          {c.assigned && pct < 100 && !d && <Badge tone="accent">Assigned to you</Badge>}
          {d && <Badge tone={d.tone}>{d.text}</Badge>}
        </div>
      </div>
      <div className="cc-body">
        <h3>{c.builtin ? 'FDE Program' : shortTitle(c.title)}</h3>
        {c.summary && <p className="muted cc-sum">{c.summary}</p>}
        <div className="cc-meta muted">
          {c.builtin ? '9 modules, playground, assignments and a final' : courseContents(c)}
        </div>
        <div className="cc-prog"><Progress value={pct} tone={pct === 100 ? 'ok' : undefined} /><span>{pct === 100 ? 'Done' : pct ? `${pct}%` : 'Not started'}</span></div>
      </div>
    </a>
  );
}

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
  const shown = list.filter((c) => !n || (c.title + ' ' + c.summary).toLowerCase().includes(n));
  const inProgress = shown.filter((c) => { const v = mine(c); return (v > 0 || lastAt(c) > 0) && v < 100; }).sort((a, b) => lastAt(b) - lastAt(a));
  const done = shown.filter((c) => mine(c) === 100);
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
  let k = 0;
  const section = (title: string, items: CourseCard[], note?: string) => items.length > 0 && (
    <section className="dsec">
      <div className="dsec-head"><h2>{title} <span className="count">{items.length}</span></h2>{note && <span className="muted small">{note}</span>}</div>
      <div className="grid c3">{items.map((c) => <CourseTile key={c.id} c={c} pct={mine(c)} i={k++} due={dueOf.get(c.id)} today={today} />)}</div>
    </section>
  );

  return (
    <div className="stack page-gap">
      <PageHead kicker={home ? 'Concretio Academy' : 'My learning'} title={home ? greeting(auth.user?.name) : 'My courses'} back={home ? undefined : { href: href(), label: 'Home' }}>
        {home ? 'Pick up where you left off, or start something new.' : 'Every course open to you, with your progress.'}
      </PageHead>
      {res.state === 'error' && <p className="muted">Could not load the full list: {res.error} Showing the FDE Program only.</p>}
      {hero && (
        <a className="continuecard" href={hero.href}>
          <span className="cc-main">
            <span className="cc-eyebrow">{inProgress.length ? 'Continue where you left off' : 'Suggested first course'}</span>
            <span className="cc-title">{hero.title}</span>
            <span className="cc-step">{hero.step}</span>
            <span className="cc-foot"><span className="btn primary">{hero.cta}<Icon name="arrow" size={16} /></span></span>
          </span>
          <span className="cc-ring" style={{ ['--p' as string]: hero.pct }} role="img" aria-label={`${hero.pct} percent complete`}><b>{hero.pct}<small>%</small></b></span>
        </a>
      )}
      {home && !n && res.state === 'ok' && list.length > 0 && (
        <div className="homestats" aria-label="Your learning at a glance">
          <div><b>{inProgress.length}</b><span>In progress</span></div>
          <div><b>{done.length}</b><span>Completed</span></div>
          <div><b>{fresh.length}</b><span>To start</span></div>
        </div>
      )}
      {(list.length > 6 || n) && (
        <div className="row">
          <input className="input catq" type="search" placeholder="Search courses" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search courses" />
        </div>
      )}
      {res.state === 'loading' && <div className="grid c3" aria-busy="true" aria-label="Loading courses"><div className="card skel tile" /><div className="card skel tile" /><div className="card skel tile" /></div>}
      {section('In progress', inProgress)}
      {section(inProgress.length || done.length ? 'Not started yet' : 'Courses', fresh, admin ? 'Admins also see drafts and archived courses.' : undefined)}
      {section('Completed', done)}
      {res.state === 'ok' && shown.length === 0 && <p className="muted">No course matches "{q}".</p>}
    </div>
  );
}

/* ---------------- One course: home, lesson, quiz ---------------- */
export function CoursePage({ slug, part, sub }: { slug: string; part?: string; sub?: string }) {
  const res = useApi(`/api/courses/${encodeURIComponent(slug)}`, (j) => j.course as Course);
  // replace, not assign: Back from the FDE Program must not land on this redirect again.
  useEffect(() => { if (slug === 'fde') window.location.replace('#/fde'); }, [slug]);
  if (res.state === 'loading') return <p className="muted">Loading the course...</p>;
  if (res.state === 'error') return <Problem error={res.error} what="course" back={{ href: href('courses'), label: 'Back to courses' }} />;
  const c = res.data;
  if (!c.body) return null; // FDE: redirected above
  if (part === 'lesson' && sub) return <LessonView c={c} lessonId={sub} />;
  if (part === 'quiz') return <QuizView c={c} />;
  if (part === 'final') return <FinalView c={c} />;
  if (part === 'certificate') return <CourseCertificate c={c} />;
  return <CourseHome c={c} />;
}

/** Courses / <course> / <page>. The course link is dropped on the course home itself. */
function CourseCrumbs({ c, here }: { c: Course; here?: string }) {
  return <Crumbs items={[{ label: 'Courses', href: href('courses') }, { label: c.title, href: href('courses', c.slug) }, ...(here ? [{ label: here }] : [])]} />;
}

/** An admin looking at a draft is previewing it: the way back goes to the editor. Everyone else, and published courses, get no extra link. */
const editorBack = (c: Course, admin: boolean) => (admin && c.status === 'draft' ? { href: href('build', c.slug), label: 'Back to editor' } : undefined);

function CourseHome({ c }: { c: Course }) {
  const p = useProgress();
  const admin = roleOf(useAuth().user) === 'admin';
  const cp = p.courses[c.id];
  const body = c.body!;
  const ids = body.lessons.map((l) => l.id);
  const pct = coursePct({ lessons: ids.length, questions: body.quiz.length, final: !!body.final }, cp, ids);
  const stepDone = (l: CourseLesson) => (kindOf(l) === 'quiz' ? !!cp?.quizzes?.[l.id]?.passed : !!cp?.lessons[l.id]);
  const next = body.lessons.find((l) => !stepDone(l));
  const done = completion(c, cp);
  const stepsDone = body.lessons.filter(stepDone).length;
  const count = (k: string) => body.lessons.filter((l) => kindOf(l) === k).length;
  // Consecutive steps with the same section name make one module. A course without sections stays one plain list.
  const groups: { name: string; items: { l: CourseLesson; i: number }[] }[] = [];
  body.lessons.forEach((l, i) => {
    const name = l.section ?? '';
    const last = groups[groups.length - 1];
    if (last && last.name === name) last.items.push({ l, i }); else groups.push({ name, items: [{ l, i }] });
  });
  const sectioned = groups.some((g) => g.name);
  const openAt = Math.max(0, groups.findIndex((g) => g.items.some((x) => x.l === next)));
  const list = useRef<HTMLDivElement>(null);
  const setAll = (open: boolean) => list.current?.querySelectorAll('details').forEach((d) => { d.open = open; });
  const cta = next ? <LinkButton variant="primary" href={href('courses', c.slug, 'lesson', next.id)}>{cp && Object.keys(cp.lessons).length ? 'Continue' : 'Start'}: {next.title}</LinkButton>
    : body.quiz.length && !cp?.quiz?.passed && c.status === 'published' ? <LinkButton variant="primary" href={href('courses', c.slug, 'quiz')}>Take the quiz</LinkButton>
    : body.final && !cp?.finalApproved && c.status === 'published' ? <LinkButton variant="primary" href={href('courses', c.slug, 'final')}>{FinalStatus.label(c)}</LinkButton>
    : done.complete && c.status === 'published' ? <LinkButton variant="primary" href={href('courses', c.slug, 'certificate')}><Icon name="award" size={16} />Get your certificate</LinkButton>
    : <Badge tone="ok">All lessons done</Badge>;
  const step = (l: CourseLesson, i: number) => {
    const d = stepDone(l);
    const k = kindOf(l);
    const qr = k === 'quiz' ? cp?.quizzes?.[l.id] : undefined;
    const note = k === 'quiz' ? (qr ? `Best ${qr.best} of ${qr.total}${qr.passed ? ', passed' : ''}` : `Quiz, ${l.questions?.length ?? 0} question${l.questions?.length === 1 ? '' : 's'}`)
      : k === 'assignment' ? (d ? 'Handed in' : 'Assignment') : d ? 'Done' : '';
    return (
      <li key={l.id} className={[k !== 'lesson' ? `ll-${k}` : '', l === next ? 'll-up' : ''].filter(Boolean).join(' ') || undefined}>
        <a href={href('courses', c.slug, 'lesson', l.id)} className={d ? 'done' : ''} aria-current={l === next ? 'step' : undefined}>
          <span className="ll-n" aria-hidden="true">{d ? <Icon name="check" size={16} /> : k === 'quiz' ? <Icon name="help" size={16} /> : k === 'assignment' ? <Icon name="pencil" size={15} /> : i + 1}</span>
          <span className="ll-t">{l.title}</span>
          {l === next ? <span className="ll-pill">Up next</span> : <span className="muted ll-s">{note}</span>}
        </a>
      </li>
    );
  };
  return (
    <div className="stack">
      <CourseCrumbs c={c} />
      <div className="cohome">
        <div className="cohead stack">
          <PageHead kicker={c.status === 'published' ? 'Course' : STATUS_LABEL[c.status]} title={c.title} back={editorBack(c, admin)}>{c.summary}</PageHead>
          {admin && <div className="row"><LinkButton size="sm" href={href('build', c.slug)}><Icon name="pencil" size={15} />Edit course</LinkButton></div>}
          {c.status === 'archived' && <div className="card notice">This course is archived. You can still read it, but the quiz is closed.</div>}
          {c.status === 'draft' && <div className="card notice">Draft: only admins can see this course.</div>}
        </div>
        <aside className={`card coside tone-${toneOf(c.slug)}`} aria-label="Your progress">
          {c.cover && <img className="co-cover" src={c.cover} alt="" decoding="async" />}
          <div className="co-top">
            <span className="cc-ring sm" style={{ ['--p' as string]: pct }} role="img" aria-label={`${pct} percent complete`}><b>{pct}<small>%</small></b></span>
            <div className="co-sum">
              <b>{stepsDone} of {body.lessons.length} step{body.lessons.length === 1 ? '' : 's'} done</b>
              <span className="muted small">{[count('lesson') && `${count('lesson')} lesson${count('lesson') === 1 ? '' : 's'}`, count('quiz') && `${count('quiz')} quiz${count('quiz') === 1 ? '' : 'zes'}`, count('assignment') && `${count('assignment')} assignment${count('assignment') === 1 ? '' : 's'}`].filter(Boolean).join(', ')}</span>
            </div>
          </div>
          <div className="co-cta">{cta}</div>
          {body.final && !done.complete && <p className="muted small">{c.reviewerName ? `${c.reviewerName} reviews` : 'A reviewer checks'} the final assessment. The course is complete once it is approved.</p>}
          {done.complete && body.final && <p className="small">Final assessment approved. This course is complete.</p>}
        </aside>
        <div className="colist" ref={list}>
          {sectioned && groups.length > 1 && (
            <div className="row colist-tools"><span className="muted small">{groups.length} modules</span><span className="grow" /><button type="button" className="btn ghost sm" onClick={() => setAll(true)}>Expand all</button><button type="button" className="btn ghost sm" onClick={() => setAll(false)}>Collapse all</button></div>
          )}
          {groups.map((g, gi) => {
            const n = g.items.filter((x) => stepDone(x.l)).length;
            const rows = <ol className="lessonlist">{g.items.map((x) => step(x.l, x.i))}</ol>;
            if (!sectioned) return <div key={gi}>{rows}</div>;
            return (
              <details key={gi + g.name} className={`modsec${n === g.items.length ? ' complete' : ''}`} open={gi === openAt}>
                <summary>
                  <span className="ms-mark" aria-hidden="true">{n === g.items.length ? <Icon name="check" size={14} /> : gi + 1}</span>
                  <span className="ms-title">{g.name || 'Lessons'}</span>
                  <span className="ms-count">{n} of {g.items.length}</span>
                  <span className="ms-bar" aria-hidden="true"><i style={{ width: `${Math.round((n / g.items.length) * 100)}%` }} /></span>
                  <Icon name="chevronDown" size={16} />
                </summary>
                {rows}
              </details>
            );
          })}
          {(body.quiz.length > 0 || body.final) && (
            <div className={sectioned ? 'modsec wrap' : undefined}>
              {sectioned && <div className="ms-head">Wrap up</div>}
              <ol className="lessonlist">
                {body.quiz.length > 0 && (
                  <li>
                    <a href={href('courses', c.slug, 'quiz')} className={cp?.quiz?.passed ? 'done' : ''}>
                      <span className="ll-n" aria-hidden="true">{cp?.quiz?.passed ? <Icon name="check" size={16} /> : <Icon name="help" size={16} />}</span>
                      <span className="ll-t">Quiz: {body.quiz.length} question{body.quiz.length === 1 ? '' : 's'}, pass mark {body.passMark}%</span>
                      <span className="muted ll-s">{cp?.quiz ? `Best ${cp.quiz.best} of ${cp.quiz.total}${cp.quiz.passed ? ', passed' : ''}` : ''}</span>
                    </a>
                  </li>
                )}
                {body.final && (
                  <li className="ll-assignment">
                    <a href={href('courses', c.slug, 'final')} className={cp?.finalApproved ? 'done' : ''}>
                      <span className="ll-n" aria-hidden="true">{cp?.finalApproved ? <Icon name="check" size={16} /> : <Icon name="award" size={15} />}</span>
                      <span className="ll-t">Final assessment: {body.final.title}</span>
                      <span className="muted ll-s">{cp?.finalApproved ? 'Approved' : 'Reviewed by ' + (c.reviewerName ?? 'a reviewer')}</span>
                    </a>
                  </li>
                )}
              </ol>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function LessonView({ c, lessonId }: { c: Course; lessonId: string }) {
  const p = useProgress();
  const auth = useAuth();
  const lessons = c.body!.lessons;
  const i = lessons.findIndex((l) => l.id === lessonId);
  if (i < 0) return <Problem error="not-found" what="lesson" back={{ href: href('courses', c.slug), label: 'Back to the course' }} />;
  const l = lessons[i]!;
  const k = kindOf(l);
  const cp = p.courses[c.id];
  const done = k === 'quiz' ? !!cp?.quizzes?.[l.id]?.passed : !!cp?.lessons[l.id];
  const prev = lessons[i - 1], next = lessons[i + 1];
  const quiz = c.body!.quiz.length > 0;
  const kicker = k === 'lesson' ? `Lesson ${i + 1} of ${lessons.length}` : `${k === 'quiz' ? 'Quiz' : 'Assignment'}, step ${i + 1} of ${lessons.length}`;
  return (
    <div className="stack lessonpage">
      {k === 'lesson' && <div className="readbar" aria-hidden="true" />}
      <CourseCrumbs c={c} here={l.title} />
      <PageHead kicker={kicker} title={l.title} back={editorBack(c, roleOf(auth.user) === 'admin')} />
      {l.video && <YouTubePlayer url={l.video} title={l.title} />}
      {k === 'lesson' && (l.body.trim() || !l.video) && <article className="card">{l.body.trim() ? <Rich md={l.body} /> : <p className="muted">This lesson has no text yet.</p>}</article>}
      {k !== 'lesson' && l.body.trim() && <article className="card intro">{<Rich md={l.body} />}</article>}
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
          <p id={`q-${q.id}`} className="quizqh"><span className="qn" aria-hidden="true">{qi + 1}</span><b><span className="sr-only">{qi + 1}. </span>{q.q}</b>{result && <span className={result.results[qi] ? 'qok' : 'qbad'}>{result.results[qi] ? 'Right' : 'Wrong'}</span>}</p>
          {q.multi && <span className="muted small quizmulti">Select all that apply</span>}
          {q.options.map((o, oi) => {
            const on = isPicked(answers[qi]!, oi);
            const missed = !!result && !result.results[qi] && !on && !!result.key?.[qi]?.includes(oi);
            return (
              <button key={oi} type="button" disabled={!!result || !open}
                className={`opt${q.multi ? ' multi' : ''}${on ? ' sel' : ''}${result && on ? (result.results[qi] ? ' right' : ' wrong') : ''}${missed ? ' answer' : ''}`}
                role={q.multi ? 'checkbox' : undefined} aria-checked={q.multi ? on : undefined} aria-pressed={q.multi ? undefined : on}
                onClick={() => pick(qi, oi)}>{q.multi ? <span className="optbox" aria-hidden="true">{on && <Icon name="check" size={13} />}</span> : <span className="optradio" aria-hidden="true"><i /></span>}<span className="opttext">{o}</span>{missed && <span className="opt-tag">Right answer</span>}</button>
            );
          })}
        </div>
      ))}
      {!result && open && (
        <div className="quizbar">
          <div className="qb-prog" aria-hidden="true"><i style={{ width: `${Math.round(((questions.length - left) / questions.length) * 100)}%` }} /></div>
          <div className="row qb-row">
            <span className="qb-count" role="status">{left > 0 ? `${questions.length - left} of ${questions.length} answered` : 'All answered. Ready to submit.'}</span>
            {err && <span className="warnText" role="alert">{err}</span>}
            <span className="grow" />
            <Button variant="primary" disabled={busy || left > 0} onClick={() => void submit()}>{busy ? 'Marking...' : 'Submit answers'}</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function QuizView({ c }: { c: Course }) {
  const p = useProgress();
  const admin = roleOf(useAuth().user) === 'admin';
  const quiz = c.body!.quiz;
  if (!quiz.length) return <Problem error="This course has no quiz." what="quiz" back={{ href: href('courses', c.slug), label: 'Back to the course' }} />;
  const last = c.body!.lessons[c.body!.lessons.length - 1];
  return (
    <div className="stack">
      <CourseCrumbs c={c} here="Quiz" />
      <PageHead kicker="Quiz" title={c.title} back={editorBack(c, admin) ?? (last ? { href: href('courses', c.slug, 'lesson', last.id), label: 'Back to last lesson' } : undefined)} />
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
      <CourseCrumbs c={c} here="Final assessment" />
      <PageHead kicker="Final assessment" title={f.title}>{c.reviewerName ? `Reviewed by ${c.reviewerName}. ` : ''}The course is complete once your hand-in is approved.</PageHead>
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
  if (mine.state === 'loading') return <div className="card muted">Loading your hand-in...</div>;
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
  if (res.state === 'loading') return <p className="muted">Loading your profile...</p>;
  if (res.state === 'error') return <div className="card stack"><b>{res.error}</b><div><LinkButton href="#/login" size="sm">Account and sign in</LinkButton></div></div>;
  const { user: u, joined, manager, reports, signIn } = res.data;
  const role = roleOf(u);
  const mine = courses.state === 'ok' ? courses.data.filter((c) => c.builtin || p.courses[c.id]) : [];
  return (
    <div className="stack">
      <PageHead kicker="My profile" title={u.name} back={{ href: href(), label: 'Home' }} />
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
          <div className="row"><Button size="sm" onClick={() => { void signOut().then(() => { window.location.hash = '/'; }); }}>Sign out</Button><LinkButton href="#/setup" size="sm">My plan and answers</LinkButton></div>
          <p className="muted small">Only an admin can change your role or manager.</p>
        </div>
        <div className="card stack">
          <b>Courses I started</b>
          {courses.state === 'loading' && <span className="muted">Loading...</span>}
          {courses.state === 'ok' && mine.length === 0 && <span className="muted">None yet.</span>}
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
          {certs.state === 'ok' && certs.data.length === 0 && <span className="muted">None yet. Finish every lesson of a course and pass its quiz to earn one.</span>}
          {certs.state === 'ok' && certs.data.map((c) => (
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
