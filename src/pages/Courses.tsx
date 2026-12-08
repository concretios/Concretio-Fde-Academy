// Course catalog (the learner's home), course home, lesson reader, course quiz and the profile page.
// The FDE Program is course 1: its card opens its own dashboard (#/fde), so nothing inside it changes.
import { dueLabel } from '../../shared/due';
import { utcDay } from '../../shared/insights';
import { useEffect, useState } from 'react';
import { FDE_COURSE, type Course } from '../../shared/courses';
import type { CourseProgress } from '../../shared/progress';
import { useApi } from '../lib/api';
import { roleOf, signOut, useAuth, type AuthUser } from '../lib/auth';
import { coursePct, fdeLastAt, shortTitle, type CourseCard } from '../lib/people';
import { href } from '../lib/router';
import { nextAction, overall } from '../lib/stats';
import { actions, useProgress } from '../lib/store';
import { Badge, Button, LinkButton, PageHead, Progress, Rich } from '../ui';
import { Icon } from '../ui/icons';
import { CourseCertificate, type MyCertificate } from './Certificates';
import { YouTubePlayer } from '../components/YouTubePlayer';
import { completion } from '../../shared/certificates';

export { coursePct };
export type { CourseCard };

const STATUS_TONE = { draft: 'warn', published: 'ok', archived: undefined } as const;
const STATUS_LABEL = { draft: 'Draft', published: 'Published', archived: 'Archived' } as const;

function Problem({ error, what }: { error: string; what: string }) {
  return (
    <div className="card stack">
      <b>{error === 'not-found' ? `This ${what} does not exist or is not published yet.` : error}</b>
      <div><LinkButton href="#/" size="sm">Back to Home</LinkButton></div>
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
    <a className="card click coursecard" href={c.builtin ? '#/fde' : href('courses', c.slug)} style={{ ['--i' as string]: i }}>
      <div className="row cc-top">
        <span className="cc-icon" aria-hidden="true"><Icon name={c.builtin ? 'award' : 'book'} /></span>
        {c.status !== 'published' && <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge>}
        {pct === 100 && <Badge tone="ok">Done</Badge>}
        {c.assigned && pct < 100 && !d && <Badge tone="accent">Assigned to you</Badge>}
        {d && <Badge tone={d.tone}>{d.text}</Badge>}
      </div>
      <h3>{c.builtin ? 'FDE Program' : shortTitle(c.title)}</h3>
      <p className="muted cc-sum">{c.summary || 'No summary yet.'}</p>
      <div className="cc-meta muted">
        {c.builtin ? '9 modules, playground, assignments and a final' : `${c.lessons ?? 0} lesson${c.lessons === 1 ? '' : 's'}${c.questions ? `, quiz of ${c.questions}` : ''}`}
      </div>
      <div className="cc-prog"><Progress value={pct} tone={pct === 100 ? 'ok' : undefined} /><span>{pct === 100 ? 'Done' : pct ? `${pct}%` : 'Not started'}</span></div>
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
      <PageHead kicker={home ? 'Concretio Academy' : 'My learning'} title={home ? greeting(auth.user?.name) : 'My courses'}>
        {home ? 'Pick up where you left off, or start something new.' : 'Every course open to you, with your progress.'}
      </PageHead>
      {res.state === 'error' && <p className="muted">Could not load the full list: {res.error} Showing the FDE Program only.</p>}
      {hero && (
        <a className="continuecard" href={hero.href}>
          <span className="cc-eyebrow">{inProgress.length ? 'Continue where you left off' : 'Suggested first course'}</span>
          <span className="cc-title">{hero.title}</span>
          <span className="cc-step">{hero.step}</span>
          <span className="cc-foot">
            <span className="cc-bar"><Progress value={hero.pct} /></span>
            <span className="cc-pct">{hero.pct}%</span>
            <span className="btn primary">{hero.cta}<Icon name="arrow" size={16} /></span>
          </span>
        </a>
      )}
      {(list.length > 6 || n) && (
        <div className="row">
          <input className="input catq" type="search" placeholder="Search courses" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search courses" />
        </div>
      )}
      {res.state === 'loading' && <div className="grid c3"><div className="card skel" /><div className="card skel" /><div className="card skel" /></div>}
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
  useEffect(() => { if (slug === 'fde') window.location.hash = '#/fde'; }, [slug]);
  if (res.state === 'loading') return <p className="muted">Loading the course...</p>;
  if (res.state === 'error') return <Problem error={res.error} what="course" />;
  const c = res.data;
  if (!c.body) return null; // FDE: redirected above
  if (part === 'lesson' && sub) return <LessonView c={c} lessonId={sub} />;
  if (part === 'quiz') return <QuizView c={c} />;
  if (part === 'certificate') return <CourseCertificate c={c} />;
  return <CourseHome c={c} />;
}

function Crumbs({ c, here }: { c: Course; here?: string }) {
  return (
    <nav className="crumbs muted" aria-label="Breadcrumb">
      <a href="#/">Home</a> / {here ? <><a href={href('courses', c.slug)}>{c.title}</a> / <span>{here}</span></> : <span>{c.title}</span>}
    </nav>
  );
}

function CourseHome({ c }: { c: Course }) {
  const p = useProgress();
  const admin = roleOf(useAuth().user) === 'admin';
  const cp = p.courses[c.id];
  const body = c.body!;
  const ids = body.lessons.map((l) => l.id);
  const pct = coursePct({ lessons: ids.length, questions: body.quiz.length }, cp, ids);
  const next = body.lessons.find((l) => !cp?.lessons[l.id]);
  const done = completion(c, cp);
  return (
    <div className="stack">
      <Crumbs c={c} />
      <PageHead kicker={c.status === 'published' ? 'Course' : STATUS_LABEL[c.status]} title={c.title}>{c.summary}</PageHead>
      {admin && <div className="row"><LinkButton size="sm" href={href('build', c.slug)}><Icon name="pencil" size={15} />Edit course</LinkButton></div>}
      {c.status === 'archived' && <div className="card notice">This course is archived. You can still read it, but the quiz is closed.</div>}
      {c.status === 'draft' && <div className="card notice">Draft: only admins can see this course.</div>}
      <div className="card stack">
        <div className="cc-prog big"><Progress value={pct} tone={pct === 100 ? 'ok' : undefined} /><span>{pct}% complete</span></div>
        <div className="row">
          {next ? <LinkButton variant="primary" href={href('courses', c.slug, 'lesson', next.id)}>{cp && Object.keys(cp.lessons).length ? 'Continue' : 'Start'}: {next.title}</LinkButton>
            : body.quiz.length && !cp?.quiz?.passed && c.status === 'published' ? <LinkButton variant="primary" href={href('courses', c.slug, 'quiz')}>Take the quiz</LinkButton>
            : done.complete && c.status === 'published' ? <LinkButton variant="primary" href={href('courses', c.slug, 'certificate')}><Icon name="award" size={16} />Get your certificate</LinkButton>
            : <Badge tone="ok">All lessons done</Badge>}
        </div>
      </div>
      <ol className="lessonlist">
        {body.lessons.map((l, i) => {
          const done = !!cp?.lessons[l.id];
          return (
            <li key={l.id}>
              <a href={href('courses', c.slug, 'lesson', l.id)} className={done ? 'done' : ''}>
                <span className="ll-n" aria-hidden="true">{done ? <Icon name="check" size={16} /> : i + 1}</span>
                <span className="ll-t">{l.title}</span>
                <span className="muted ll-s">{done ? 'Done' : ''}</span>
              </a>
            </li>
          );
        })}
        {body.quiz.length > 0 && (
          <li>
            <a href={href('courses', c.slug, 'quiz')} className={cp?.quiz?.passed ? 'done' : ''}>
              <span className="ll-n" aria-hidden="true">{cp?.quiz?.passed ? <Icon name="check" size={16} /> : <Icon name="help" size={16} />}</span>
              <span className="ll-t">Quiz: {body.quiz.length} question{body.quiz.length === 1 ? '' : 's'}, pass mark {body.passMark}%</span>
              <span className="muted ll-s">{cp?.quiz ? `Best ${cp.quiz.best} of ${cp.quiz.total}${cp.quiz.passed ? ', passed' : ''}` : ''}</span>
            </a>
          </li>
        )}
      </ol>
    </div>
  );
}

function LessonView({ c, lessonId }: { c: Course; lessonId: string }) {
  const p = useProgress();
  const auth = useAuth();
  const lessons = c.body!.lessons;
  const i = lessons.findIndex((l) => l.id === lessonId);
  if (i < 0) return <Problem error="not-found" what="lesson" />;
  const l = lessons[i]!;
  const done = !!p.courses[c.id]?.lessons[l.id];
  const prev = lessons[i - 1], next = lessons[i + 1];
  const quiz = c.body!.quiz.length > 0;
  return (
    <div className="stack">
      <Crumbs c={c} here={`Lesson ${i + 1} of ${lessons.length}`} />
      <PageHead kicker={`Lesson ${i + 1}`} title={l.title} />
      {l.video && <YouTubePlayer url={l.video} title={l.title} />}
      {(l.body.trim() || !l.video) && <article className="card">{l.body.trim() ? <Rich md={l.body} /> : <p className="muted">This lesson has no text yet.</p>}</article>}
      <div className="row lessonnav">
        {prev ? <LinkButton href={href('courses', c.slug, 'lesson', prev.id)}>Previous</LinkButton> : <LinkButton href={href('courses', c.slug)}>Course home</LinkButton>}
        <span className="grow" />
        {done ? <Badge tone="ok">Done</Badge>
          : auth.status === 'user' && <Button variant="primary" onClick={() => actions.markCourseLesson(c.id, l.id, l.title)}>Mark as done</Button>}
        {next ? <LinkButton href={href('courses', c.slug, 'lesson', next.id)}>Next lesson</LinkButton>
          : quiz ? <LinkButton href={href('courses', c.slug, 'quiz')}>Go to the quiz</LinkButton>
          : <LinkButton href={href('courses', c.slug)}>Finish</LinkButton>}
      </div>
    </div>
  );
}

interface Graded { score: number; total: number; passMark: number; passed: boolean; results: boolean[]; progress: CourseProgress }

function QuizView({ c }: { c: Course }) {
  const p = useProgress();
  const quiz = c.body!.quiz;
  const [answers, setAnswers] = useState<number[]>(() => quiz.map(() => -1));
  const [result, setResult] = useState<Graded | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const best = p.courses[c.id]?.quiz;
  if (!quiz.length) return <Problem error="This course has no quiz." what="quiz" />;
  const open = c.status === 'published';
  const left = answers.filter((a) => a < 0).length;

  const submit = async () => {
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/courses/${encodeURIComponent(c.slug)}/quiz`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error || `Could not submit (${r.status})`); return; }
      setResult(j as Graded);
      if (j.progress?.quiz) actions.setCourseQuiz(c.id, j.progress.quiz, c.title, j.score, j.total);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    } catch { setErr('The server is not reachable. Your answers are still here; try again.'); }
    finally { setBusy(false); }
  };
  const retry = () => { setResult(null); setAnswers(quiz.map(() => -1)); };

  return (
    <div className="stack">
      <Crumbs c={c} here="Quiz" />
      <PageHead kicker="Quiz" title={c.title}>{quiz.length} question{quiz.length === 1 ? '' : 's'}. You pass with {c.body!.passMark}% or more. Your answers are marked by the server.</PageHead>
      {best && !result && <p className="muted">Your best so far: {best.best} of {best.total}{best.passed ? ' (passed)' : ''}, {best.attempts} attempt{best.attempts === 1 ? '' : 's'}.</p>}
      {!open && <div className="card notice">This course is {c.status}, so the quiz is closed.</div>}
      {result && (
        <div className={`card quizresult ${result.passed ? 'pass' : 'fail'}`} role="status">
          <b>{result.passed ? 'Passed' : 'Not passed yet'}: {result.score} of {result.total} ({Math.round((result.score / result.total) * 100)}%)</b>
          <span className="muted">{result.passed ? 'Well done. Your result is saved.' : `You need ${result.passMark}%. Read the lessons again and retry.`}</span>
          <div className="row">
            {result.passed && completion(c, p.courses[c.id]).complete && <LinkButton variant="primary" href={href('courses', c.slug, 'certificate')}><Icon name="award" size={16} />Get your certificate</LinkButton>}
            <Button onClick={retry}>Try again</Button><LinkButton href={href('courses', c.slug)}>Course home</LinkButton>
          </div>
        </div>
      )}
      {quiz.map((q, qi) => (
        <fieldset key={q.id} className="card quizq">
          <legend><b>{qi + 1}. {q.q}</b>{result && <span className={result.results[qi] ? 'qok' : 'qbad'}>{result.results[qi] ? 'Right' : 'Wrong'}</span>}</legend>
          {q.options.map((o, oi) => (
            <button key={oi} type="button" disabled={!!result || !open}
              className={`opt${answers[qi] === oi ? ' sel' : ''}${result && answers[qi] === oi ? (result.results[qi] ? ' right' : ' wrong') : ''}`}
              aria-pressed={answers[qi] === oi}
              onClick={() => setAnswers((a) => a.map((x, k) => (k === qi ? oi : x)))}>{o}</button>
          ))}
        </fieldset>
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
      <PageHead kicker="My profile" title={u.name} />
      <div className="grid c2 profgrid">
        <div className="card stack profcard">
          <div className="row"><span className="avatar big" aria-hidden="true">{(u.name || u.email)[0]!.toUpperCase()}</span><div><b>{u.name}</b><div className="muted">{u.email}</div></div></div>
          <dl className="kv">
            <dt>Role</dt><dd><Badge tone="accent">{ROLE_TEXT[role][0]}</Badge> <span className="muted">{ROLE_TEXT[role][1]}</span></dd>
            <dt>Reports to</dt><dd>{manager ? <>{manager.name} <span className="muted">({manager.email})</span></> : <span className="muted">No manager set</span>}</dd>
            {role !== 'learner' && <><dt>Direct reports</dt><dd>{reports} {reports > 0 && <a href="#/">View team</a>}</dd></>}
            <dt>Member since</dt><dd>{joined ? new Date(joined).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Unknown'}</dd>
            <dt>Signs in with</dt><dd>{signIn === 'google' ? 'Google' : 'Email and password'}</dd>
          </dl>
          <div className="row"><Button size="sm" onClick={() => { void signOut().then(() => { window.location.hash = '/'; }); }}>Sign out</Button><LinkButton href="#/setup" size="sm">My plan and answers</LinkButton></div>
          <p className="muted small">Only an admin can change your role or manager.</p>
        </div>
        <div className="card stack">
          <b>My courses</b>
          {courses.state === 'loading' && <span className="muted">Loading...</span>}
          {mine.map((c) => {
            const pct = c.builtin ? overall(p).pct : coursePct(c, p.courses[c.id]);
            return (
              <a key={c.id} className="mycourse" href={c.builtin ? '#/fde' : href('courses', c.slug)}>
                <span>{c.title}</span>
                <div className="cc-prog"><Progress value={pct} tone={pct === 100 ? 'ok' : undefined} /><span>{pct}%</span></div>
              </a>
            );
          })}
          <LinkButton href="#/" size="sm">Browse all courses</LinkButton>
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
