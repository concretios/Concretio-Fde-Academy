// Learner Home (#/). What to do next and what needs attention, not the course list (that is My learning, #/courses):
// the lesson to continue and the next course to start, due dates and alerts, a progress snapshot, certificates and the
// leaderboard position. Every number comes from an endpoint that already exists; hand-ins sent back for changes come from
// /api/handins/needs-changes. Each block loads on its own, so one failing call never blanks the page.
import type { ReactNode } from 'react';
import { dueLabel, longDay } from '../../shared/due';
import { kindOf, type Course } from '../../shared/courses';
import { utcDay, type MyInsights } from '../../shared/insights';
import type { CourseProgress } from '../../shared/progress';
import { useApi } from '../lib/api';
import { useAuth } from '../lib/auth';
import { coursePct, shortTitle, courseContents, type CourseCard } from '../lib/people';
import { rankPeople, type LeaderInput } from '../lib/leaderboard';
import { href } from '../lib/router';
import { useProgress } from '../lib/store';
import { Badge, EmptyState, LinkButton, LoadError, PageHead, Progress, Skeleton, StatCard } from '../ui';
import { Icon, type IconName } from '../ui/icons';
import { greeting } from './Courses';
import { verifyUrl, type MyCertificate } from './Certificates';
import { Panel } from './Dashboards';
import { localDay } from './Insights';

interface MyDue { courseId: string; slug: string; title: string; due: string; done: boolean }
interface SentBack { slug: string; courseTitle: string; lessonId: string; title: string; isFinal: boolean; feedback: string | null; reviewedAt: number | null }
interface Note { id: string; text: string; link: string | null; at: number; read: boolean }

const DUE_SHOWN = 4;
const NOTES_SHOWN = 3;
const CERTS_SHOWN = 5;

/** When the learner last did something in a course: a step done, a quiz taken or the final approved. 0 when never. */
const touchedAt = (cp: CourseProgress | undefined) =>
  cp ? Math.max(0, cp.quiz?.at ?? 0, cp.finalApproved ?? 0, ...Object.values(cp.lessons), ...Object.values(cp.quizzes ?? {}).map((q) => q.at)) : 0;

/** The first step not done: the next lesson, quiz or assignment, then the course quiz, then the final assessment. Null when none is left. */
function nextStep(c: Course, cp: CourseProgress | undefined): { what: string; title: string; to: string } | null {
  const body = c.body;
  if (!body) return null;
  const step = body.lessons.find((l) => !(kindOf(l) === 'quiz' ? cp?.quizzes?.[l.id]?.passed : cp?.lessons[l.id]));
  if (step) return { what: { lesson: 'Next lesson', quiz: 'Next quiz', assignment: 'Next assignment' }[kindOf(step)], title: step.title, to: href('courses', c.slug, 'lesson', step.id) };
  if (body.quiz.length && !cp?.quiz?.passed) return { what: 'Next', title: 'The course quiz', to: href('courses', c.slug, 'quiz') };
  if (body.final && !cp?.finalApproved) return { what: 'Next', title: `Final assessment: ${body.final.title}`, to: href('courses', c.slug, 'final') };
  return null;
}

interface Item { key: string; icon: IconName; tone: 'bad' | 'warn' | 'info'; to: string | null; title: string; meta?: string; badge: ReactNode }

function Row({ it }: { it: Item }) {
  const inner = (
    <>
      <span className={`lh-ic ${it.tone}`} aria-hidden="true"><Icon name={it.icon} size={16} /></span>
      <span className="lh-txt"><b>{it.title}</b>{it.meta && <small>{it.meta}</small>}</span>
      {it.badge}
    </>
  );
  return <li>{it.to ? <a className="lh-row" href={it.to}>{inner}</a> : <div className="lh-row">{inner}</div>}</li>;
}

const issued = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export function LearnerHome() {
  const auth = useAuth();
  const p = useProgress();
  const courses = useApi('/api/courses', (j) => ((j.courses ?? []) as CourseCard[]).filter((c) => c.open !== false && c.status === 'published'));
  const dues = useApi('/api/due/mine', (j) => (j.due ?? []) as MyDue[]);
  const sentBack = useApi('/api/handins/needs-changes', (j) => (j.handins ?? []) as SentBack[]);
  const notes = useApi('/api/notifications', (j) => ((j.notifications ?? []) as Note[]).filter((n) => !n.read));
  const ins = useApi(`/api/insights/me?today=${localDay()}`, (j) => j.insights as MyInsights);
  const certs = useApi('/api/certificates/mine', (j) => (j.certificates ?? []) as MyCertificate[]);
  const board = useApi('/api/leaderboard', (j) => ({ people: (j.people ?? []) as LeaderInput[], me: String(j.me ?? '') }));
  const today = utcDay(Date.now());

  // Which course comes next: the one touched last that is not finished, else the first not started (assigned first, then soonest due).
  const list = courses.state === 'ok' ? courses.data : [];
  const dueOf = new Map(dues.state === 'ok' ? dues.data.map((d) => [d.courseId, d.due]) : []);
  const pct = (c: CourseCard) => coursePct(c, p.courses[c.id]);
  const touched = (c: CourseCard) => touchedAt(p.courses[c.id]);
  const inProgress = list.filter((c) => pct(c) < 100 && (pct(c) > 0 || touched(c) > 0)).sort((a, b) => touched(b) - touched(a));
  const fresh = list.filter((c) => pct(c) < 100 && !inProgress.includes(c))
    .sort((a, b) => Number(!!b.assigned) - Number(!!a.assigned) || (dueOf.get(a.id) ?? '9999').localeCompare(dueOf.get(b.id) ?? '9999'));
  const cont = inProgress[0];
  const nextUp = fresh[0];
  // The lesson inside the course to continue comes from that one course (its steps are not in the list).
  const detail = useApi(cont ? `/api/courses/${encodeURIComponent(cont.slug)}` : null, (j) => j.course as Course);
  const step = cont && detail.state === 'ok' && detail.data.id === cont.id ? nextStep(detail.data, p.courses[cont.id]) : null;

  const continueCard = cont && (() => {
    const cp = p.courses[cont.id];
    const total = cont.lessons ?? 0;
    const done = Math.min(total, Object.keys(cp?.lessons ?? {}).length + Object.values(cp?.quizzes ?? {}).filter((q) => q.passed).length);
    return (
      <a className="continuecard lc-continue" href={step?.to ?? href('courses', cont.slug)}>
        <span className="cc-eyebrow">Continue where you left off</span>
        <span className="cc-title">{shortTitle(cont.title)}</span>
        {step && <span className="cc-step"><b>{step.what}:</b> {step.title}</span>}
        <span className="cc-step">{done} of {total} step{total === 1 ? '' : 's'} done</span>
        <span className="cc-foot">
          <span className="cc-bar"><Progress value={pct(cont)} /></span>
          <span className="cc-pct">{pct(cont)}%</span>
          <span className="btn primary">Continue<Icon name="arrow" size={16} /></span>
        </span>
      </a>
    );
  })();
  const nextCard = nextUp && (
    <a className="continuecard lc-continue" href={href('courses', nextUp.slug)}>
      <span className="cc-eyebrow">Next up</span>
      <span className="cc-title">{shortTitle(nextUp.title)}</span>
      <span className="cc-step">{nextUp.summary || courseContents(nextUp)}</span>
      <span className="cc-foot">
        {dueOf.get(nextUp.id) && <Badge tone={dueLabel(dueOf.get(nextUp.id)!, today).tone}>{dueLabel(dueOf.get(nextUp.id)!, today).text}</Badge>}
        {nextUp.assigned && !dueOf.get(nextUp.id) && <Badge tone="accent">Assigned to you</Badge>}
        <span className="btn primary">Start<Icon name="arrow" size={16} /></span>
      </span>
    </a>
  );

  // Due dates and alerts, most urgent first: unfinished due dates, hand-ins to fix, unread notifications.
  const items: Item[] = [];
  const dueRows = dues.state === 'ok' ? dues.data.filter((d) => !d.done).sort((a, b) => a.due.localeCompare(b.due)) : [];
  for (const d of dueRows.slice(0, DUE_SHOWN)) {
    const l = dueLabel(d.due, today);
    items.push({ key: `due-${d.courseId}`, icon: 'calendar', tone: l.tone, to: href('courses', d.slug), title: shortTitle(d.title), meta: `Finish by ${longDay(d.due)}`, badge: <Badge tone={l.tone}>{l.text}</Badge> });
  }
  if (sentBack.state === 'ok') for (const h of sentBack.data) {
    items.push({ key: `redo-${h.slug}-${h.lessonId}`, icon: 'pencil', tone: 'warn', to: h.isFinal ? href('courses', h.slug, 'final') : href('courses', h.slug, 'lesson', h.lessonId), title: `${h.title}: changes asked for`, meta: `${shortTitle(h.courseTitle)}. ${h.feedback ?? 'Your reviewer asked for changes.'}`, badge: <Badge tone="warn">Needs changes</Badge> });
  }
  const unread = notes.state === 'ok' ? notes.data : [];
  for (const n of unread.slice(0, NOTES_SHOWN)) items.push({ key: `note-${n.id}`, icon: 'mail', tone: 'info', to: n.link, title: n.text, badge: <Badge tone="accent">New</Badge> });
  const failed = [dues, sentBack, notes].filter((x) => x.state === 'error');
  const alertsLoading = [dues, sentBack, notes].some((x) => x.state === 'loading');

  // Progress snapshot.
  const done = list.filter((c) => pct(c) === 100).length;
  const stepsDone = list.reduce((a, c) => { const cp = p.courses[c.id]; return a + Math.min(c.lessons ?? 0, Object.keys(cp?.lessons ?? {}).length + Object.values(cp?.quizzes ?? {}).filter((q) => q.passed).length); }, 0);
  const stepsAll = list.reduce((a, c) => a + (c.lessons ?? 0), 0);
  const quizzesPassed = list.reduce((a, c) => { const cp = p.courses[c.id]; return a + (cp?.quiz?.passed ? 1 : 0) + Object.values(cp?.quizzes ?? {}).filter((q) => q.passed).length; }, 0);
  const skel = <div className="kpi skel" />;
  const m = ins.state === 'ok' ? ins.data : null;

  const rows = board.state === 'ok' ? rankPeople(board.data.people) : [];
  const mine = board.state === 'ok' ? rows.find((r) => r.id === board.data.me) : undefined;
  const valid = certs.state === 'ok' ? certs.data.filter((c) => c.status === 'valid').sort((a, b) => b.issuedAt - a.issuedAt) : [];

  return (
    <div className="stack page-gap">
      <PageHead kicker="Concretio Academy" title={greeting(auth.user?.name)}>Your next step, what needs attention, and how you are doing. Every course is under <a className="lh-herolink" href={href('courses')}>My learning</a>.</PageHead>
      <div className="lc-home">
        <div className="lc-main">
          <section className="lc-catalog" aria-label="What to do next">
            {courses.state === 'loading' && <Skeleton className="adm-skel" lines={3} />}
            {courses.state === 'error' && <LoadError error={courses.error} onRetry={courses.reload} title="Could not load your courses" />}
            {continueCard}
            {nextCard}
            {courses.state === 'ok' && !cont && !nextUp && (list.length === 0
              ? <EmptyState title="No courses are open to you yet." hint="New courses and assignments show up here and in your notifications." />
              : <EmptyState title="You have finished every course. Well done." hint="See how you rank, or open your certificates."
                  action={<span className="lh-actions"><LinkButton variant="primary" href={href('insights', 'leaderboard')}>See the leaderboard</LinkButton><LinkButton href={href('profile')}>Your certificates</LinkButton></span>} />)}
          </section>

          <Panel title="Due dates and alerts">
            {failed.map((x, i) => x.state === 'error' && <LoadError key={i} error={x.error} onRetry={x.reload} title="Part of this list could not load" />)}
            {alertsLoading && items.length === 0 ? <Skeleton className="adm-skel" lines={3} />
              : items.length === 0 && failed.length === 0 ? <EmptyState title="You are all caught up." hint="No due dates, hand-ins to fix or unread notifications." />
              : <ul className="lh-list">{items.map((it) => <Row key={it.key} it={it} />)}</ul>}
            {(dueRows.length > DUE_SHOWN || unread.length > NOTES_SHOWN) && (
              <p className="lh-more t-meta">
                {dueRows.length > DUE_SHOWN && <>{dueRows.length - DUE_SHOWN} more due date{dueRows.length - DUE_SHOWN === 1 ? '' : 's'} on <a href={href('courses')}>My learning</a>. </>}
                {unread.length > NOTES_SHOWN && <>{unread.length - NOTES_SHOWN} more unread in the bell.</>}
              </p>
            )}
          </Panel>

          <section aria-label="Your progress">
            <h2 className="t-section lh-h">Your progress</h2>
            <div className="kpis lh-kpis">
              {courses.state === 'loading' ? <>{skel}{skel}</> : <>
                <StatCard icon="award" label="Courses completed" value={done} hint={`of ${list.length} course${list.length === 1 ? '' : 's'} open to you`} tone={done ? 'ok' : undefined} />
                <StatCard icon="check" label="Lessons done" value={stepsDone} hint={`of ${stepsAll} in your courses`} />
              </>}
              {ins.state === 'loading' ? <>{skel}{skel}</> : <>
                <StatCard icon="flag" label="Streak" value={m ? `${m.streak.current} day${m.streak.current === 1 ? '' : 's'}` : '-'} hint={m ? `Best ${m.streak.best}` : 'Could not load'} tone={m && m.streak.current >= 3 ? 'ok' : undefined} />
                <StatCard icon="help" label="Quiz results" value={!m ? '-' : m.quiz.accuracy === null ? 'No quizzes yet' : `${m.quiz.accuracy}%`} hint={!m ? 'Could not load' : m.quiz.questions ? `${quizzesPassed} passed, ${m.quiz.right} of ${m.quiz.questions} right` : 'Take a quiz to see this'} tone={m && m.quiz.accuracy !== null && m.quiz.accuracy < 70 ? 'warn' : undefined} />
              </>}
            </div>
          </section>
        </div>

        <aside className="lc-rail" aria-label="Certificates and leaderboard">
          <div className="kpis">
            {board.state === 'loading' ? skel : (
              <StatCard icon="trophy" label="Leaderboard" value={mine ? `#${mine.rank}` : '-'} href={href('insights', 'leaderboard')}
                hint={board.state === 'error' ? 'Could not load' : mine ? `of ${rows.length} people, ${mine.certificates} certificate${mine.certificates === 1 ? '' : 's'}` : 'Not ranked yet'} tone="blue" />
            )}
          </div>
          <Panel title="Certificates" action={<a className="small" href={href('profile')}>All</a>}>
            {certs.state === 'loading' ? <Skeleton className="adm-skel" lines={2} />
              : certs.state === 'error' ? <LoadError error={certs.error} onRetry={certs.reload} />
              : valid.length === 0 ? <p className="panel-empty">None yet. Finish a course and its certificate shows up here.</p>
              : <ul className="lh-list">{valid.slice(0, CERTS_SHOWN).map((c) => (
                <li key={c.id}>
                  <a className="lh-row" href={verifyUrl(c.id)} aria-label={`Verify the certificate for ${c.course}`}>
                    <span className="lh-ic ok" aria-hidden="true"><Icon name="award" size={16} /></span>
                    <span className="lh-txt"><b>{c.course}</b><small>Issued {issued(c.issuedAt)}. Credential {c.id}</small></span>
                    <Icon name="arrow" size={16} />
                  </a>
                </li>
              ))}</ul>}
            {valid.length > CERTS_SHOWN && <p className="lh-more t-meta">{valid.length - CERTS_SHOWN} more on <a href={href('profile')}>your profile</a>.</p>}
          </Panel>
        </aside>
      </div>
    </div>
  );
}
