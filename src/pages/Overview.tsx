import { allAssignments, allExercises, allLessons, modules } from '../content';
import { href } from '../lib/router';
import { hours, lessonDone, moduleStats, nextAction, overall, skillLevels, totalMinutes } from '../lib/stats';
import { planOf, type Plan } from '../lib/plan';
import { resetAll } from '../lib/auth';
import { streak, useProgress, type Progress as P } from '../lib/store';
import type { Module } from '../content/types';
import { ScopeToggle } from '../components/Scope';
import { SalesforceCard } from './Salesforce';
import { Badge, Button, EmptyState, LinkButton, PageHead, PagedList, Progress, Ring, StatCard } from '../ui';
import { Icon } from '../ui/icons';
import { ask } from '../ui/confirm';
import { LevelPicker } from './Start';

export function achievements(p: P) {
  const solvedSec = allExercises.filter((e) => e.exercise.category === 'security' && p.exercises[e.exercise.id]?.done).length;
  const perfect = Object.values(p.quiz).some((q) => q.best === q.total && q.total > 0);
  const st = streak(p.days);
  const lessonsDone = allLessons.filter((l) => lessonDone(p, l.lesson)).length;
  return [
    { id: 'first', name: 'First steps', desc: 'Complete your first lesson', got: lessonsDone >= 1 },
    { id: 'perfect', name: 'Perfect score', desc: '100% on any quiz', got: perfect },
    { id: 'streak', name: 'On a roll', desc: 'Learn 3 days in a row', got: st.best >= 3 },
    { id: 'ex', name: 'Hands on', desc: 'Solve 5 playground exercises', got: Object.values(p.exercises).filter((e) => e.done).length >= 5 },
    { id: 'sec', name: 'Security sleuth', desc: 'Solve 2 security reviews', got: solvedSec >= 2 },
    { id: 'builder', name: 'Builder', desc: 'Complete an assignment', got: allAssignments.some((a) => p.assignments[a.assignment.id]?.done) },
    { id: 'mod', name: 'Module master', desc: 'Complete a whole module', got: modules.some((m) => moduleStats(p, m).complete) },
    { id: 'cert', name: 'Certified', desc: 'Pass the final assessment', got: !!p.final?.passed },
  ];
}

function ModuleCards({ mods, p, plain }: { mods: Module[]; p: P; plain?: boolean }) {
  return (
    <ul className="tcards">
      {mods.map((m) => {
        const s = moduleStats(p, m);
        const target = m.lessons.find((l) => !lessonDone(p, l)) ?? m.lessons[0];
        return (
          <li key={m.id}>
            <a className="tcard lc-mod" href={href('lesson', target.id)}>
              <div className="tcard-top">
                <span className={`tcard-ic ${s.complete ? 'tone-green' : 'tone-blue'} lc-num`} aria-hidden="true">{s.complete ? <Icon name="check" size={18} /> : m.number}</span>
                {!plain && (s.complete ? <Badge tone="ok">Complete</Badge> : <Badge>{s.pct}%</Badge>)}
              </div>
              <div className="lc-titleblock">
                <span className="t-label">Module {m.number}</span>
                <h3 className="tcard-title" title={m.title}>{m.title}</h3>
              </div>
              {plain ? <p className="tcard-desc">{m.tagline}</p> : <div className="tcard-prog lc-foot"><Progress value={s.pct} tone={s.complete ? 'ok' : undefined} /></div>}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/** The recommended modules first, in order. Everything else is one click away, never hidden for good. */
function PlanSection({ plan, p, plain }: { plan: Plan; p: P; plain?: boolean }) {
  const hideRest = !!plan.sf && !p.profile.all; // Salesforce learners get a focused path; the rest is hidden, not locked
  return (
    <section className="dsec lc-sec">
      <div className="dsec-head">
        <h2 className="t-section">Your plan</h2>
        <a className="t-link small" href={href('setup')}>Change my answers</a>
      </div>
      <p className="t-meta lc-lead">
        {plan.modules.length} academy module{plan.modules.length === 1 ? '' : 's'}{plan.sf ? ' and the Salesforce courses' : ''}, {hours(plan.minutesLeft)} left{plan.weeks ? `, about ${plan.weeks} week${plan.weeks === 1 ? '' : 's'} at ${plan.hoursPerWeek} hours a week` : ''}.
      </p>
      <ModuleCards mods={plan.modules} p={p} plain={plain} />
      <ScopeToggle />
      {plan.rest.length > 0 && !hideRest && (
        <details className="moremods lc-more">
          <summary>Show the other {plan.rest.length} module{plan.rest.length === 1 ? '' : 's'}</summary>
          <p className="t-meta">Not part of your plan, but fully open. Start any of them whenever you like.</p>
          <ModuleCards mods={plan.rest} p={p} plain={plain} />
        </details>
      )}
    </section>
  );
}

/** The three stages of the program. Linked once there is progress to show; plain text before the first lesson. */
function JourneySteps({ steps, now }: { steps: readonly (readonly [string, string | null, string, boolean])[]; now?: string }) {
  return (
    <ol className="lc-journey">
      {steps.map(([label, to, sub, done], i) => {
        const body = (
          <>
            <span className="lc-step-n" aria-hidden="true">{done ? <Icon name="check" size={14} /> : i + 1}</span>
            <span className="lc-step-t"><b>{label}</b><span className="t-meta">{sub}</span></span>
          </>
        );
        return (
          <li key={label} className={done ? 'done' : now === label ? 'now' : ''}>
            {to ? <a href={to} className="lc-jstep">{body}</a> : <div className="lc-jstep">{body}</div>}
          </li>
        );
      })}
    </ol>
  );
}

const RULES = [
  ['Plan before code', 'Use plan mode and agree the approach first.'],
  ['Tests decide done', 'Green checks, not confident prose, finish a task.'],
  ['Read every diff', 'You own what you merge, generated or not.'],
  ['Safe environments only', 'Experiment in sandboxes, never on production data.'],
  ['No secrets in prompts', 'Keys and customer data never go into a prompt.'],
] as const;

export function Dashboard() {
  const plan = planOf(useProgress());
  const p = useProgress();
  const o = overall(p);
  const next = nextAction(p);
  const st = streak(p.days);
  const solved = allExercises.filter((e) => p.exercises[e.exercise.id]?.done).length;
  const scores = Object.values(p.quiz);
  const avg = scores.length ? Math.round(scores.reduce((a, q) => a + (q.best / q.total) * 100, 0) / scores.length) : null;
  const ach = achievements(p);
  // Before the first lesson there is nothing to measure yet: show the single choice that gets them started.
  const fresh = o.done === 0 && Object.keys(p.lessonsViewed).length === 0;
  const rules = (
    <details className="moremods rules lc-more">
      <summary>Five rules for every session</summary>
      <ul className="tcards lc-rules">
        {RULES.map(([t, d]) => (
          <li key={t} className="tcard"><h3 className="tcard-title">{t}</h3><p className="tcard-desc">{d}</p></li>
        ))}
      </ul>
    </details>
  );
  if (fresh && plan) return (
    <div className="stack page-gap">
      <div className="hero lc-hero">
        <div className="kicker">FDE Program</div>
        <h1>Your plan is ready.</h1>
        <p className="muted">{plan.modules.length} module{plan.modules.length === 1 ? '' : 's'}, {hours(plan.minutesLeft)} of lessons and assignments{plan.weeks ? `, about ${plan.weeks} week${plan.weeks === 1 ? '' : 's'} at ${plan.hoursPerWeek} hours a week` : ''}. Nothing is locked, so you can open any module whenever you like.</p>
        <div className="row"><LinkButton variant="primary" href={next.href}>{next.label}</LinkButton></div>
      </div>
      {p.profile.sf && <SalesforceCard />}
      <PlanSection plan={plan} p={p} plain />
      {rules}
    </div>
  );
  if (fresh) return (
    <div className="stack page-gap">
      <div className="hero lc-hero">
        <div className="kicker">FDE Program</div>
        <h1>Welcome. Which of these sounds like you?</h1>
        <p className="muted">FDE stands for Forward Deployed Engineer: a developer who works with a client to solve their real problem. By the end you can use Claude Code safely on real work. One click takes you to your first lesson. About {hours(totalMinutes().lessons + totalMinutes().assignments).replace('about ', '')} of lessons and practice in total, at your own pace, and nothing is locked.</p>
        <LevelPicker />
      </div>
      <section className="dsec lc-sec">
        <h2 className="t-section">The path ahead</h2>
        <JourneySteps steps={[['Learn', null, 'Short lessons with a quiz at the end', false], ['Practice', null, 'Exercises and real assignments', false], ['Prove', null, 'A final assessment', false]]} />
      </section>
      <section className="dsec lc-sec">
        <h2 className="t-section">All modules</h2>
        <ModuleCards mods={modules} p={p} plain />
      </section>
      {rules}
    </div>
  );
  return (
    <div className="stack page-gap">
      <div className="hero row lc-hero lc-hero-ring">
        <Ring value={o.pct} label="complete" />
        <div className="lc-hero-body">
          <div className="kicker">FDE Program</div>
          <h1>{o.done === 0 ? 'Welcome. Start your first lesson.' : 'Keep going, you are making progress.'}</h1>
          <p className="muted">From AI coding tool user to confident AI-assisted engineer. {allLessons.length} lessons, {allExercises.length} exercises, {allAssignments.length} assignments and a final assessment.</p>
          <div className="row">
            <LinkButton variant="primary" href={next.href}>{next.label}</LinkButton>
          </div>
          <div className="t-meta">{next.why} Press <kbd>C</kbd> anytime to continue.</div>
        </div>
      </div>
      <div className="kpis">
        <StatCard label="Lessons done" value={`${o.lessons}/${allLessons.length}`} icon="book" />
        <StatCard label="Quiz average" value={avg === null ? '–' : `${avg}%`} icon="help" />
        <StatCard label="Learning streak" value={`${st.current} day${st.current === 1 ? '' : 's'}`} hint={`best ${st.best}`} icon="flag" />
        <StatCard label="Exercises solved" value={`${solved}/${allExercises.length}`} icon="play" />
      </div>
      {p.profile.sf && <SalesforceCard />}
      <section className="dsec lc-sec">
        <h2 className="t-section">Your journey</h2>
        <JourneySteps now={next.step} steps={[
          ['Learn', '#/path', o.lessons + '/' + allLessons.length + ' lessons done', o.lessons === allLessons.length],
          ['Practice', '#/playground', o.exercises + '/' + allExercises.length + ' exercises, ' + o.assigns + '/' + allAssignments.length + ' assignments', o.assigns === allAssignments.length && o.exercises === allExercises.length],
          ['Prove', '#/final', p.final?.passed ? 'Final assessment passed' : 'Final assessment pending', !!p.final?.passed],
        ]} />
      </section>
      {plan ? <PlanSection plan={plan} p={p} /> : <section className="dsec lc-sec"><h2 className="t-section">Your modules</h2><ModuleCards mods={modules} p={p} /></section>}
      {rules}
      <section className="dsec lc-sec">
        <div className="dsec-head">
          <h2 className="t-section">Achievements</h2>
          {p.final?.passed && <a className="btn sm primary" href={href('certificate', 'final')}>View your certificate</a>}
        </div>
        <ul className="tcards lc-achs">
          {ach.map((a) => (
            <li key={a.id} className={`tcard ${a.got ? 'got' : 'lock'}`}>
              <div className="tcard-top">
                <span className={`tcard-ic ${a.got ? 'tone-blue' : ''}`} aria-hidden="true"><Icon name="award" /></span>
                {a.got && <Icon name="check" size={16} />}
              </div>
              <h3 className="tcard-title">{a.name}</h3>
              <p className="tcard-desc">{a.desc}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function ProgressPage() {
  const p = useProgress();
  const o = overall(p);
  const sk = skillLevels(p);
  const st = streak(p.days);
  return (
    <div className="stack page-gap">
      <PageHead kicker="My progress" title="Skills, scores and history" />
      <ul className="tcards">
        <li className="tcard lc-overall">
          <Ring value={o.pct} />
          <div className="lc-titleblock"><h3 className="tcard-title">Overall</h3><span className="t-meta">{o.done}/{o.total} units</span><span className="t-meta">Streak {st.current}, best {st.best}</span></div>
        </li>
        <li className="tcard">
          <h3 className="tcard-title">Final assessment</h3>
          <p className="tcard-desc">{p.final ? `${Math.round((p.final.score / p.final.total) * 100)}% on theory (${p.final.attempts} attempt(s))` : 'Not attempted'}</p>
          <div className="tcard-foot">{p.final?.passed ? <Badge tone="ok">Theory passed</Badge> : <LinkButton size="sm" href={href('final')}>Open</LinkButton>}</div>
        </li>
        <li className="tcard">
          <h3 className="tcard-title">Active days</h3>
          <b className="t-number">{p.days.length}</b>
        </li>
      </ul>
      <section className="dsec lc-sec">
        <h2 className="t-section">Skill progression</h2>
        <ul className="tcards">
          {sk.map((s) => (
            <li key={s.skill} className="tcard lc-skill">
              <div className="tcard-top"><h3 className="tcard-title" title={s.skill}>{s.skill}</h3><Badge tone={s.pct >= 60 ? 'ok' : 'accent'}>{s.level}</Badge></div>
              <div className="tcard-prog lc-foot"><Progress value={s.pct} /></div>
            </li>
          ))}
        </ul>
      </section>
      <section className="dsec lc-sec">
        <h2 className="t-section">Modules and quiz scores</h2>
        <div className="admtablewrap">
          <table className="admtable">
            <thead><tr><th>Module</th><th className="num">Lessons</th><th className="num">Assignments</th><th className="num">Quiz avg</th><th className="end">Status</th></tr></thead>
            <tbody>
              {modules.map((m) => { const s = moduleStats(p, m); return (
                <tr key={m.id}>
                  <td data-label="Module" title={`${m.number}. ${m.title}`}>{m.number}. {m.title}</td>
                  <td className="num" data-label="Lessons">{s.lessonsDone}/{s.lessonsTotal}</td>
                  <td className="num" data-label="Assignments">{s.assignmentsDone}/{s.assignmentsTotal}</td>
                  <td className="num" data-label="Quiz avg">{s.quizAvg === null ? '–' : `${s.quizAvg}%`}</td>
                  <td className="end" data-label="Status"><Badge tone={s.complete ? 'ok' : s.started ? 'accent' : undefined}>{s.complete ? 'Complete' : s.started ? 'In progress' : 'Not started'}</Badge></td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
      </section>
      <section className="dsec lc-sec">
        <h2 className="t-section">Learning history</h2>
        {p.history.length === 0 ? <EmptyState title="Nothing yet. Finish a lesson or exercise and it appears here." /> : (
          <div className="card lc-history">
            <PagedList label="Learning history" pageSize={10} items={p.history.slice(0, 40).map((h, i) => ({ ...h, k: `${h.t}-${i}` }))} getKey={(h) => h.k}
              render={(h) => <div className="lc-tl"><span>{h.text}</span><time className="t-meta">{new Date(h.t).toLocaleString()}</time></div>} />
          </div>
        )}
      </section>
      <div>
        <Button onClick={async () => { if (await ask({ title: 'Reset all progress?', body: 'If you are signed in, your saved account progress is erased too. This cannot be undone.', confirmLabel: 'Reset progress', tone: 'danger' })) void resetAll(); }}>Reset progress</Button>
      </div>
    </div>
  );
}
