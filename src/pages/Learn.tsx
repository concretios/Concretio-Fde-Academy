import { useEffect, useRef, useState } from 'react';
import { nextAction } from '../lib/stats';
import { ScopeToggle } from '../components/Scope';
import { planOf } from '../lib/plan';
import { allLessons, lessonById, moduleById, modules, nextLessonAfter, prevLessonBefore } from '../content';
import { BlockView } from '../components/Blocks';
import { GoDeeper } from '../components/GoDeeper';
import { Quiz } from '../components/Quiz';
import { href } from '../lib/router';
import { day1Done, hours, lessonDone, moduleStats, startNumber, totalMinutes, unmetRequirements } from '../lib/stats';
import { actions, useProgress } from '../lib/store';
import { Badge, Button, Card, LinkButton, PageHead, Progress, Rich } from '../ui';
import { Icon } from '../ui/icons';

export function PathPage() {
  const p = useProgress();
  const nx = nextAction(p);
  const plan = planOf(p);
  const isNext = (href: string) => nx.href === href || nx.href === `${href}/quiz`;
  return (
    <div className="stack page-gap">
      <div>
        <PageHead kicker="Learning path" title="Nine modules, one direction">
          Work top to bottom. Each module builds on the ones before it; the path shows what to finish first.
          Total time: {hours(totalMinutes().lessons + totalMinutes().assignments)}. Not sure where to begin? Try the <a href={href('start')}>Start here</a> page.
        </PageHead>
        <ScopeToggle />
      </div>
      <ol className="tcards lf-mods">
        {modules.filter((m) => !(plan?.sf && !p.profile.all) || plan.modules.includes(m)).map((m) => {
          const s = moduleStats(p, m);
          const unmet = unmetRequirements(p, m);
          const mins = m.lessons.reduce((a, l) => a + l.minutes, 0) + m.assignments.reduce((a, x) => a + (x.minutes ?? 0), 0);
          return (
            <li key={m.id} className={`tcard lf-mod ${s.complete ? 'done' : s.started ? 'active' : ''}`}>
              <div className="tcard-top lf-mod-top">
                <span className={`tcard-ic lf-modnum ${s.complete ? 'tone-green' : s.started ? 'tone-blue' : 'tone-navy'}`} aria-label={s.complete ? `Module ${m.number}, complete` : `Module ${m.number}`}>{s.complete ? '✓' : m.number}</span>
                <div className="lf-mod-badges">{plan?.modules.includes(m) && <Badge tone="accent">In your plan</Badge>}{p.track && m.number === startNumber(p) && <Badge tone="ok">Your starting point</Badge>}<Badge tone="accent">{m.level}</Badge><Badge>{hours(mins)}</Badge>{s.complete && <Badge tone="ok">Complete</Badge>}</div>
              </div>
              <h2 className="tcard-title" title={m.title}>{m.title}</h2>
              <p className="tcard-desc lf-mod-desc">{m.tagline}</p>
              {(m.requires.length > 0 || unmet.length > 0) && (
                <div className="lf-mod-req">
                  {m.requires.length > 0 && <div className="t-meta">Builds on: {m.requires.map((r) => moduleById(r)?.title ?? r).join(', ')}</div>}
                  {unmet.length > 0 && <div className="t-meta lf-warn">Recommended first: finish {unmet.map((u) => `Module ${u.number}`).join(', ')}.</div>}
                </div>
              )}
              <div className="lf-mod-prog">
                <Progress value={s.pct} tone={s.complete ? 'ok' : undefined} />
                <div className="t-meta lf-num">{s.lessonsDone}/{s.lessonsTotal} lessons, {s.assignmentsDone}/{s.assignmentsTotal} assignments{s.quizAvg !== null ? `, quiz average ${s.quizAvg}%` : ''}</div>
              </div>
              <details className="lf-mod-out">
                <summary>You will be able to</summary>
                <ul>{m.outcomes.map((o) => <li key={o}>{o}</li>)}</ul>
              </details>
              <div className="lf-lrows">
                {m.lessons.map((l, i) => (
                  <a key={l.id} href={href('lesson', l.id)} className={`lf-lrow${isNext(`#/lesson/${l.id}`) ? ' next' : ''}${lessonDone(p, l) ? ' done' : ''}`}>
                    <span className="lf-lrow-t">{lessonDone(p, l) ? '✓ ' : ''}Lesson {i + 1}: {l.title}{isNext(`#/lesson/${l.id}`) && <> <Badge tone="ok">Next</Badge></>}</span>
                    <span className="t-meta lf-num">{l.minutes} min{p.quiz[l.id] ? `, quiz ${p.quiz[l.id].best}/${p.quiz[l.id].total}` : ''}</span>
                  </a>
                ))}
                {m.assignments.map((a) => (
                  <a key={a.id} href={href('assignments', a.id)} className={`lf-lrow asg${nx.href === `#/assignments/${a.id}` ? ' next' : ''}${p.assignments[a.id]?.done ? ' done' : ''}`}>
                    <span className="lf-lrow-t">{p.assignments[a.id]?.done ? '✓ ' : ''}Assignment: {a.title}{nx.href === `#/assignments/${a.id}` && <> <Badge tone="ok">Next</Badge></>}</span>
                    <span className="t-meta">practical</span>
                  </a>
                ))}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function LessonPage({ id, scrollToQuiz }: { id: string; scrollToQuiz?: boolean }) {
  const p = useProgress();
  const found = lessonById(id);
  useEffect(() => { if (found) actions.viewLesson(found.lesson.id, found.lesson.title); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  // A list of the lesson's sections, built from its headings, so a long lesson is easy to move around in.
  const bodyRef = useRef<HTMLDivElement>(null);
  const [outline, setOutline] = useState<{ id: string; text: string }[]>([]);
  useEffect(() => {
    const hs = Array.from(bodyRef.current?.querySelectorAll<HTMLElement>('h3.rich-h') ?? []);
    hs.forEach((h, i) => { h.id = `sec-${i}`; });
    setOutline(hs.map((h, i) => ({ id: `sec-${i}`, text: h.textContent ?? '' })));
  }, [id]);
  const jump = (target: string) => document.getElementById(target)?.scrollIntoView({ block: 'start' });
  useEffect(() => { if (scrollToQuiz) setTimeout(() => document.getElementById("quiz")?.scrollIntoView({ behavior: "smooth" }), 300); }, [scrollToQuiz, id]);
  if (!found) return <><PageHead title="Lesson not found">Pick a lesson from the learning path.</PageHead><LinkButton href={href('path')}>Back to the path</LinkButton></>;
  const { lesson, module: m, index } = found;
  const next = nextLessonAfter(lesson.id);
  // Previous crosses module edges. The path hides modules outside a Salesforce plan, so skip those; with none left, go to the path.
  const plan = planOf(p);
  const hidden = (mod: typeof m) => !!plan?.sf && !p.profile.all && !plan.modules.includes(mod);
  let prev = prevLessonBefore(lesson.id);
  while (prev && hidden(prev.module)) prev = prevLessonBefore(prev.lesson.id);
  const done = lessonDone(p, lesson);
  const q = p.quiz[lesson.id];
  const ms = moduleStats(p, m);
  const sections = outline.length > 1 ? <ol>{outline.map((o) => <li key={o.id}><button className="linklike" onClick={() => jump(o.id)}>{o.text}</button></li>)}</ol> : null;
  return (
    <div className="lf-lesson">
      <PageHead kicker={`Module ${m.number}, lesson ${index + 1} of ${m.lessons.length}`} title={lesson.title} trail={[{ label: 'FDE Program', href: href('fde') }, { label: 'Path', href: href('path') }, { label: `Module ${m.number}` }]} />
      <div className={`lf-lgrid${sections ? '' : ' no-outline'}`}>
        {sections && (
          <nav className="lf-outline" aria-label="In this lesson">
            <div className="t-label">In this lesson ({outline.length} sections)</div>
            {sections}
          </nav>
        )}
        <div className="lf-lmain">
          {m.number >= 3 && !day1Done(p) && (
            <div className="callout warn">
              <div className="ct">Do the Day 1 proof first</div>
              <p style={{ margin: '4px 0' }}>This module assumes you have run the real Claude Code. <a href={href('assignments', 'm2-a1')}>Complete the Day 1 assignment</a> (about 45 minutes), then come back. You can still read on.</p>
            </div>
          )}
          {lesson.summary && <div className="insight"><b>In short:</b> {lesson.summary}</div>}
          <Card className="lf-objectives">
            <b>By the end of this lesson you can:</b>
            <ul>{lesson.objectives.map((o) => <li key={o}>{o}</li>)}</ul>
          </Card>
          <div className="row lf-narrow-tools">
            <Button size="sm" onClick={() => jump('quiz')}>Skip to the quiz</Button>
            {sections && (
              <details className="outline">
                <summary>In this lesson ({outline.length} sections)</summary>
                {sections}
              </details>
            )}
          </div>
          <div ref={bodyRef} className="lf-lbody">{lesson.blocks.map((b, i) => <BlockView key={i} block={b} />)}</div>
          <GoDeeper lessonId={lesson.id} />
          <section className="lf-quiz" id="quiz" aria-labelledby="quiz-h">
            <h2 id="quiz-h" className="t-section lf-h2">Knowledge check</h2>
            <p className="t-meta">{lesson.quiz.length} questions. Reach 70% to complete this lesson. Retry as often as you like.</p>
            {lesson.quiz.length > 0
              ? <Quiz questions={lesson.quiz} previous={p.quiz[lesson.id]} onFinish={(s, t, a) => actions.recordQuiz(lesson.id, lesson.title, s, t, a)} />
              : <div><Button variant="primary" onClick={() => actions.markLesson(lesson.id, lesson.title, true)}>Mark lesson complete</Button></div>}
          </section>
          {done && (() => { const n = nextAction(p); return (
            <div className="hero lf-next">
              <div className="kicker">Lesson complete. What is next?</div>
              <h3>{n.label}</h3>
              <p className="t-meta">{n.why}</p>
              <div><LinkButton variant="primary" href={n.href}>Continue</LinkButton></div>
            </div>); })()}
          <div className="row spread lf-lnav">
            {prev ? <LinkButton href={href('lesson', prev.lesson.id)}>Previous lesson</LinkButton> : <LinkButton href={href('path')}>Back to the path</LinkButton>}
            {next ? <LinkButton href={href('lesson', next.lesson.id)}>Next: {next.lesson.title}</LinkButton>
              : <LinkButton href={href('final')}>Go to final assessment</LinkButton>}
          </div>
        </div>
        <aside className="lf-lside" aria-label="Lesson status">
          <div className="card lf-sidecard">
            <div className="row lf-sidebadges">
              <Badge>{lesson.minutes} min</Badge>
              {done && <Badge tone="ok">Completed</Badge>}
              {q && <Badge>Best quiz {q.best}/{q.total}</Badge>}
            </div>
            <div className="lf-sideprog">
              <div className="t-label">Module {m.number}</div>
              <Progress value={ms.pct} tone={ms.complete ? 'ok' : undefined} />
              <div className="t-meta lf-num">{ms.lessonsDone}/{ms.lessonsTotal} lessons, {ms.assignmentsDone}/{ms.assignmentsTotal} assignments</div>
            </div>
            <Button size="sm" className="lf-wide-only" onClick={() => jump('quiz')}>Skip to the quiz</Button>
          </div>
        </aside>
      </div>
    </div>
  );
}

export function KnowledgePage({ lessonId }: { lessonId?: string }) {
  const p = useProgress();
  if (lessonId) {
    const f = lessonById(lessonId);
    if (!f) return <><PageHead title="Quiz not found" /><LinkButton href={href('knowledge')}>Back to knowledge checks</LinkButton></>;
    return (
      <div className="lf-doc lf-quizpage">
        <PageHead kicker={`Module ${f.module.number}`} title={f.lesson.title} trail={[{ label: 'FDE Program', href: href('fde') }, { label: 'Knowledge checks', href: href('knowledge') }]}
          actions={<LinkButton variant="ghost" href={href('lesson', f.lesson.id)}>Read the lesson</LinkButton>} />
        <Quiz questions={f.lesson.quiz} previous={p.quiz[f.lesson.id]} onFinish={(s, t, a) => actions.recordQuiz(f.lesson.id, f.lesson.title, s, t, a)} />
      </div>
    );
  }
  const taken = Object.values(p.quiz);
  const avg = taken.length ? Math.round(taken.reduce((a, q) => a + (q.best / q.total) * 100, 0) / taken.length) : null;
  return (
    <div className="stack page-gap">
      <PageHead kicker="Knowledge check" title="Test decisions, not definitions">
        Every lesson ends with its own quiz. Use this page to test out: pass a quiz (70%) and that lesson counts as done, even if you skip the reading. Scores are tracked and you can retry any quiz.
      </PageHead>
      <div className="lf-summary">
        <span><b className="lf-num">{taken.length}/{allLessons.length}</b> quizzes taken</span>
        {avg !== null && <span>Average best score <b className="lf-num">{avg}%</b></span>}
      </div>
      <div className="lf-agroups">
        {modules.map((m) => (
          <section key={m.id} className="dsec lf-agroup" data-span={Math.min(m.lessons.length, 3)} aria-labelledby={`km-${m.id}`}>
            <div className="dsec-head"><h2 id={`km-${m.id}`} className="t-section" title={`Module ${m.number}: ${m.title}`}>Module {m.number}: {m.title}</h2></div>
            <ul className="tcards lf-acards">
              {m.lessons.map((l) => {
                const q = p.quiz[l.id];
                return (
                  <li key={l.id}>
                    <a className="tcard lf-qcard" href={href('knowledge', l.id)}>
                      <div className="tcard-top">
                        <span className="tcard-ic tone-navy" aria-hidden><Icon name="list" size={18} /></span>
                        {q && (q.best / q.total >= 0.7 ? <Badge tone="ok">Passed</Badge> : <Badge tone="warn">Retry</Badge>)}
                      </div>
                      <h3 className="tcard-title" title={l.title}>{l.title}</h3>
                      <div className="tcard-meta lf-num">{l.quiz.length} questions{q ? `, best ${q.best}/${q.total}, ${q.attempts} attempt${q.attempts > 1 ? 's' : ''}` : ''}</div>
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

export { Rich };
