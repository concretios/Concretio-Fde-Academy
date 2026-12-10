import { useEffect, useMemo, useRef, useState } from 'react';
import { allAssignments, allExercises, assignmentById, finalAssessment, finalSalesforce, lessonById, moduleById, modules, resources as allResources } from '../content';
import { ResourceItem } from '../components/GoDeeper';
import { ExerciseView } from '../components/Exercises';
import { Quiz, shuffle } from '../components/Quiz';
import { finalLastModule } from '../lib/plan';
import { ALL_MODULES } from '../../shared/fdeFinal';
import { href } from '../lib/router';
import { requiredSfItems } from '../lib/sfPath';
import { actions, useProgress } from '../lib/store';
import { Icon } from '../ui/icons';
import { Badge, Button, Card, Crumbs, CopyButton, EmptyState, LinkButton, PageHead, Progress, Rich } from '../ui';

const CATS: Record<string, string> = { all: 'All', command: 'Commands', workflow: 'Workflows', prompt: 'Prompts', security: 'Security', approach: 'Approach' };

export function PlaygroundPage({ id }: { id?: string }) {
  const p = useProgress();
  const [cat, setCat] = useState('all');
  const [sel, setSel] = useState<string | null>(id ?? null);
  const panelRef = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);
  useEffect(() => { if (id) { setSel(id); setCat("all"); } }, [id]);
  const list = allExercises.filter((e) => cat === 'all' || e.exercise.category === cat);
  const solved = allExercises.filter((e) => p.exercises[e.exercise.id]?.done).length;
  const cur = allExercises.find((e) => e.exercise.id === sel) ?? list[0];
  const curId = cur?.exercise.id;
  const groups = modules.map((m) => ({ m, items: list.filter((e) => e.module.id === m.id) })).filter((g) => g.items.length > 0);
  // The list scrolls on its own, so after picking an exercise bring the exercise itself into view.
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    const el = panelRef.current;
    if (el && (el.getBoundingClientRect().top < 0 || window.innerWidth <= 860)) el.scrollIntoView({ block: 'start' });
  }, [curId]);
  if (id && !allExercises.some((e) => e.exercise.id === id)) return <PageHead title="Exercise not found" trail={[{ label: 'FDE Program', href: href('fde') }, { label: 'Playground', href: href('playground') }]}>There is no exercise with this address.</PageHead>;
  return (
    <div className="lf-doc">
      <PageHead kicker="Playground" title="Hands-on, simulated practice" trail={id && cur ? [{ label: 'FDE Program', href: href('fde') }, { label: 'Playground', href: href('playground') }] : undefined}>
        Pick the command, order the workflow, fix the prompt, find the vulnerability. {solved}/{allExercises.length} solved.
      </PageHead>
      <div className="lf-chips" role="group" aria-label="Filter by category">
        {Object.entries(CATS).map(([k, v]) => (
          <button key={k} type="button" className="lf-chip" aria-pressed={cat === k} onClick={() => { setCat(k); setSel(null); }}>{v}</button>
        ))}
      </div>
      {list.length === 0 ? <EmptyState title="No exercises in this category yet." /> : (
        <div className="grid playgrid lf-playgrid">
          <div className="pglist" aria-label="Exercises by module">
            {groups.map((g) => (
              <div key={g.m.id} className="pgroup">
                <div className="pghead t-label" title={`Module ${g.m.number}: ${g.m.title}`}>Module {g.m.number}: {g.m.title}</div>
                {g.items.map((e) => (
                  <button key={e.exercise.id} className={`opt pgitem ${curId === e.exercise.id ? 'sel' : ''}`} onClick={() => setSel(e.exercise.id)} aria-current={curId === e.exercise.id ? 'true' : undefined}>
                    {p.exercises[e.exercise.id]?.done ? '✓ ' : ''}{e.exercise.title}
                    <div className="t-meta">{CATS[e.exercise.category] ?? e.exercise.category}</div>
                  </button>
                ))}
              </div>
            ))}
          </div>
          <div ref={panelRef} className="pgpanel">{cur && <ExerciseView key={cur.exercise.id} ex={cur.exercise} />}</div>
        </div>
      )}
    </div>
  );
}

const REPO_URL = 'https://github.com/concretio-teams/Concretio-Fde-Academy';
const MIN_EVIDENCE = 20; // characters of notes or a link needed before an assignment can be marked complete

function mentorSummary(a: { title: string; checklist: string[] }, moduleNo: number, st: { checked: number[]; done: boolean; notes: string }): string {
  const ticked = a.checklist.filter((_, i) => st.checked.includes(i));
  const open = a.checklist.filter((_, i) => !st.checked.includes(i));
  return [
    `Assignment: ${a.title} (Module ${moduleNo})`,
    `Status: ${st.done ? 'marked complete' : 'in progress'}, ${ticked.length}/${a.checklist.length} criteria ticked`,
    '',
    'Criteria I can show:',
    ...(ticked.length ? ticked.map((c) => `- ${c}`) : ['- none yet']),
    '',
    'Criteria still open:',
    ...(open.length ? open.map((c) => `- ${c}`) : ['- none']),
    '',
    'My notes and links:',
    st.notes.trim() || '(nothing added)',
  ].join(String.fromCharCode(10));
}

export function AssignmentsPage({ id }: { id?: string }) {
  const p = useProgress();
  const [filter, setFilter] = useState<AFilter>('all');
  const f = id ? assignmentById(id) : undefined;
  if (id && !f) return <><PageHead title="Assignment not found" /><LinkButton href={href('assignments')}>Back to assignments</LinkButton></>;
  if (f) {
    const { assignment: a, module: m } = f;
    const st = p.assignments[a.id] ?? { checked: [], done: false, notes: '' };
    const all = st.checked.length === a.checklist.length;
    const hasEvidence = st.notes.trim().length >= MIN_EVIDENCE;
    return (
      <div className="lf-doc">
        <PageHead kicker="Practical assignment" title={a.title} trail={[{ label: 'FDE Program', href: href('fde') }, { label: 'Assignments', href: href('assignments') }]} />
        <div className="row lf-badges">
          {a.minutes && <Badge>About {a.minutes} min</Badge>}
          <Badge tone="accent">Module {m.number}: {m.title}</Badge>
        </div>
        {a.starter && (
          <div className="callout tip">
            <div className="ct">Starter project provided</div>
            <p style={{ margin: '4px 0' }}>Open the <a href={`${REPO_URL}/tree/main/${a.starter}`} target="_blank" rel="noreferrer"><code>{a.starter}</code> folder on GitHub</a>. Copy it out of the repo before you start, and read its README first.</p>
            <p className="small muted" style={{ margin: 0 }}>To get it: <code>git clone {REPO_URL}.git</code>, then copy the folder somewhere of your own. It needs Node 18 or newer and has no packages to install.</p>
          </div>
        )}
        <Card><Rich md={a.brief} /></Card>
        <section className="dsec"><h2 className="t-section">Steps</h2><Rich md={a.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')} /></section>
        {a.example && <details className="lf-details"><summary>See an example of a good result</summary><Rich md={a.example} /></details>}
        <div className="callout info"><div className="ct">Deliverable</div>{a.deliverable}</div>
        {a.hint && <details className="lf-details"><summary>Need a hint?</summary><Rich md={a.hint} /></details>}
        <div className="card lf-self">
          <h2 className="t-section">Self-assessment</h2>
          <p className="t-meta">Tick each criterion only when you can honestly show it in your work. To finish, paste your deliverable or a link to it in the notes below. That is the evidence a mentor reads.</p>
          <div>
            {a.checklist.map((c, i) => (
              <label key={i} className="checkrow">
                <input type="checkbox" checked={st.checked.includes(i)} onChange={() => actions.toggleCheck(a.id, i)} />
                <span>{c}</span>
              </label>
            ))}
          </div>
          <h2 className="t-section">Your notes</h2>
          <textarea value={st.notes} aria-label="Your deliverable and notes" placeholder="Paste your deliverable, or a link to it (repo, document, gist). Add the prompts you used and what you learned." onChange={(e) => actions.setNotes(a.id, e.target.value)} />
          <div className="row">
            {st.done
              ? <><Badge tone="ok">Completed</Badge><Button onClick={() => actions.completeAssignment(a.id, a.title, false)}>Reopen</Button></>
              : <Button variant="primary" disabled={!all || !hasEvidence} onClick={() => actions.completeAssignment(a.id, a.title, true)}>Mark assignment complete</Button>}
            {!st.done && !all && <span className="small muted">{st.checked.length}/{a.checklist.length} criteria ticked</span>}
            {!st.done && all && !hasEvidence && <span className="small muted">Add your deliverable or a link in the notes to finish</span>}
            <CopyButton className="btn sm" text={mentorSummary(a, m.number, st)} label="Copy summary for your mentor" />
          </div>
        </div>
      </div>
    );
  }
  const statusOf = (aid: string): AStatus => { const st = p.assignments[aid]; return st?.done ? 'done' : st?.checked.length ? 'progress' : 'new'; };
  const done = allAssignments.filter((x) => statusOf(x.assignment.id) === 'done').length;
  const inProgress = allAssignments.filter((x) => statusOf(x.assignment.id) === 'progress').length;
  const shown = allAssignments.filter((x) => filter === 'all' || statusOf(x.assignment.id) === filter);
  const groups = modules
    .map((m) => ({ m, all: allAssignments.filter((x) => x.module.id === m.id), items: shown.filter((x) => x.module.id === m.id) }))
    .filter((g) => g.items.length > 0);
  const count = (k: AFilter) => (k === 'all' ? allAssignments.length : allAssignments.filter((x) => statusOf(x.assignment.id) === k).length);
  return (
    <div className="stack page-gap">
      <PageHead kicker="Assignments" title="Build real things">Small, practical challenges after each module. {done}/{allAssignments.length} complete.</PageHead>
      <div className="lf-toolbar">
        <div className="lf-summary" aria-label="Summary">
          <span><b className="lf-num">{done}</b> of <b className="lf-num">{allAssignments.length}</b> done</span>
          <span><b className="lf-num">{inProgress}</b> in progress</span>
        </div>
        <div className="lf-chips" role="group" aria-label="Filter by status">
          {A_FILTERS.map(([k, label]) => (
            <button key={k} type="button" className="lf-chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>{label}<span className="lf-chip-n">{count(k)}</span></button>
          ))}
        </div>
      </div>
      {groups.length === 0 && <EmptyState title="No assignments match this filter." />}
      <div className="lf-agroups">
      {groups.map(({ m, all, items }) => (
        <details key={m.id} className="dsec lf-agroup" open>
          <summary className="dsec-head lf-ahead">
            <span className="lf-achev" aria-hidden><Icon name="chevronDown" size={18} /></span>
            <h2 id={`am-${m.id}`} className="t-section" title={`Module ${m.number}: ${m.title}`}>Module {m.number}: {m.title}</h2>
            <span className="t-meta lf-num">{all.filter((x) => statusOf(x.assignment.id) === 'done').length}/{all.length} done</span>
          </summary>
          <ul className="tcards lf-acards">
            {items.map(({ assignment: a }) => {
              const st = p.assignments[a.id];
              const s = statusOf(a.id);
              const ticked = st?.checked.length ?? 0;
              return (
                <li key={a.id}>
                  <a className="tcard lf-acard" href={href('assignments', a.id)}>
                    <div className="tcard-top">
                      <span className="tcard-ic tone-blue" aria-hidden><Icon name="pencil" size={18} /></span>
                      {s === 'done' ? <Badge tone="ok">Done</Badge> : s === 'progress' ? <Badge tone="info">In progress</Badge> : <Badge>Not started</Badge>}
                    </div>
                    <h3 className="tcard-title" title={a.title}>{a.title}</h3>
                    {a.minutes ? <div className="tcard-meta"><span className="lf-metachip">About {a.minutes} min</span></div> : null}
                    <p className="tcard-desc" title={a.deliverable}>{a.deliverable}</p>
                    <div className="tcard-prog lf-acard-prog">
                      <Progress value={Math.round((ticked / a.checklist.length) * 100)} tone={s === 'done' ? 'ok' : undefined} />
                      <span className="lf-num">{ticked} of {a.checklist.length} criteria</span>
                    </div>
                    <div className="lf-acard-foot"><span className="t-link">{s === 'done' ? 'Review' : s === 'progress' ? 'Continue' : 'Start'}</span><Icon name="arrow" size={16} /></div>
                  </a>
                </li>
              );
            })}
          </ul>
        </details>
      ))}
      </div>
    </div>
  );
}

type AStatus = 'new' | 'progress' | 'done';
type AFilter = 'all' | AStatus;
const A_FILTERS: [AFilter, string][] = [['all', 'All'], ['new', 'Not started'], ['progress', 'In progress'], ['done', 'Done']];

const LEVEL_OF: Record<string, string> = { Foundation: 'Beginner', Core: 'Intermediate', Advanced: 'Advanced', Professional: 'Advanced' };
const FORMATS: [string, string][] = [['all', 'Everything'], ['watch', 'Watch or take a course'], ['read', 'Read']];
const LEVELS_F: [string, string][] = [['all', 'Any level'], ['Beginner', 'Beginner'], ['Intermediate', 'Intermediate'], ['Advanced', 'Advanced']];
const NEW_HERE = ['res-course-claude-101', 'res-quickstart', 'res-video-mastering'];

export function ResourcesPage() {
  const prog = useProgress();
  const [fmt, setFmt] = useState('all');
  const [level, setLevel] = useState('all');
  const resources = allResources.filter((r) => r.audience !== 'salesforce' || prog.profile.sf || prog.profile.all);
  const total = resources.reduce((a, r) => a + r.minutes, 0);
  const primary = (r: (typeof resources)[number]) => lessonById(r.lessons?.[0] ?? '')?.module ?? moduleById(r.modules[0]);
  const shown = resources.filter((r) => {
    const watch = r.type === 'Video' || r.type === 'Course';
    if (fmt === 'watch' && !watch) return false;
    if (fmt === 'read' && watch) return false;
    const m = primary(r);
    return level === 'all' || (m ? LEVEL_OF[m.level] === level : false);
  });
  const starters = resources.filter((r) => NEW_HERE.includes(r.id));
  return (
    <div className="stack page-gap">
      <PageHead kicker="Resources" title="Find the right video or doc">
        {resources.length} free resources, about {Math.round(total / 6) / 10} hours in total. Every lesson also lists its own picks under <b>Go deeper</b>. Here is everything, grouped by module.
      </PageHead>
      {resources.length === 0 && <EmptyState title="Resources are being verified." />}
      {fmt === 'all' && level === 'all' && starters.length > 0 && (
        <section className="dsec lf-starters" aria-labelledby="res-new">
          <h2 id="res-new" className="t-section">New here? Start with one of these</h2>
          <div className="tcards">{starters.map((r) => <ResourceItem key={r.id} r={r} />)}</div>
        </section>
      )}
      <div className="lf-filters">
        <div className="lf-chips" role="group" aria-label="Format">
          {FORMATS.map(([k, v]) => <button key={k} type="button" className="lf-chip" aria-pressed={fmt === k} onClick={() => setFmt(k)}>{v}</button>)}
        </div>
        <div className="lf-chips" role="group" aria-label="Level">
          {LEVELS_F.map(([k, v]) => <button key={k} type="button" className="lf-chip" aria-pressed={level === k} onClick={() => setLevel(k)}>{v}</button>)}
        </div>
      </div>
      {shown.length === 0 && <EmptyState title="Nothing matches those filters. Try Everything or Any level." />}
      {modules.map((m) => {
        const items = shown.filter((r) => primary(r)?.id === m.id);
        if (items.length === 0) return null;
        return (
          <section key={m.id} className="dsec" aria-labelledby={`rm-${m.id}`}>
            <div className="dsec-head">
              <h2 id={`rm-${m.id}`} className="t-section">Module {m.number}: {m.title}</h2>
              <Badge tone="accent">{LEVEL_OF[m.level]}</Badge>
            </div>
            <div className="tcards">
              {items.map((r) => <ResourceItem key={r.id} r={r} showLessons />)}
            </div>
          </section>
        );
      })}
      <p className="t-meta">Links were checked on {resources[0]?.verified}. Anthropic renames pages often; tell us if one is broken.</p>
    </div>
  );
}

export function FinalPage() {
  const p = useProgress();
  const fa = finalAssessment;
  const sfx = p.profile.sf ? finalSalesforce : null; // learners on the Salesforce FDE program also sit the Salesforce exam
  const last = finalLastModule(p); // the exam covers the learner's own path, not modules they were never recommended
  const [started, setStarted] = useState(false);
  const [sfStarted, setSfStarted] = useState(false);
  const [mark, setMark] = useState<{ state: 'idle' | 'saving' | 'ok' | 'error'; error?: string }>({ state: 'idle' });
  const numOf = (id: string) => modules.find((m) => m.id === id)?.number ?? 0;
  const scoped = useMemo(() => fa ? {
    questions: fa.questions.filter((q) => numOf(q.module) <= last),
    practical: fa.practical.filter((t) => !t.module || numOf(t.module) <= last),
  } : null, [fa, last]);
  const qs = useMemo(() => (scoped ? shuffle(scoped.questions) : []), [scoped, started]);
  const sfQs = useMemo(() => (sfx ? shuffle(sfx.questions) : []), [sfx, sfStarted]);
  if (!fa || !scoped) return <div className="lf-doc"><PageHead title="Final assessment" kicker="Final" trail={[{ label: 'FDE Program', href: href('fde') }]}>The final assessment is being prepared.</PageHead><div><LinkButton href={href('fde')}>Back to Overview</LinkButton></div></div>;
  // The server marks the exam and keeps the result, so a pass (and its certificate) cannot be forged in the browser.
  const submitFinal = (answers: number[]) => {
    setMark({ state: 'saving' });
    fetch('/api/fde/final', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers: Object.fromEntries(qs.map((q, i) => [q.id, answers[i]])) }) })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) return setMark({ state: 'error', error: j.error || `Your result was not saved (${r.status}). Retake the exam.` });
        actions.setFinal(j.final, j.score, j.total);
        setMark({ state: 'ok' });
      })
      .catch(() => setMark({ state: 'error', error: 'The server is not reachable, so your result was not saved. Check your connection and retake the exam.' }));
  };
  const fin = p.final;
  const sfFin = p.sfFinal;
  const tasks = [...scoped.practical, ...(sfx?.practical ?? [])];
  const practicalDone = tasks.every((t) => (p.finalPractical[t.id]?.length ?? 0) === t.criteria.length);
  const theoryPassed = !!fin?.passed;
  const sfPassed = !!sfFin?.passed;
  const certified = theoryPassed && practicalDone && (!sfx || sfPassed);
  const level = p.profile.sf;
  const proof = level ? requiredSfItems().filter((i) => i.kind === 'Superbadge' || i.kind === 'Exam') : [];
  const all = p.profile.sf && p.profile.all;
  return (
    <div className="lf-doc">
      <PageHead kicker="Final assessment" title="Show you can do it" trail={[{ label: 'FDE Program', href: href('fde') }]}>
        {sfx
          ? `Part 1 is a ${scoped.questions.length}-question academy exam. Part 2 is a ${sfx.questions.length}-question Salesforce exam. Part 3 is ${tasks.length} practical tasks you complete in a real repository or sandbox and self-certify. Pass mark ${fa.passMark}%.`
          : `Part 1 is a ${scoped.questions.length}-question scenario exam (pass mark ${fa.passMark}%). Part 2 is ${tasks.length} practical task${tasks.length === 1 ? '' : 's'} you complete in a real repository and self-certify.`}
      </PageHead>
      {last < ALL_MODULES && <p className="t-meta lf-note">The academy exam covers Modules 1 to {last}, the modules in your plan. {all ? '' : 'The rest are not tested.'}</p>}
      {certified && (
        <div className="hero">
          <div className="kicker">Certified</div>
          <h2>FDE Program complete</h2>
          <p>Theory {fin ? Math.round((fin.score / fin.total) * 100) : 0}%{sfx && sfFin ? `, Salesforce exam ${Math.round((sfFin.score / sfFin.total) * 100)}%` : ''} and all practical tasks done. You are ready to use Claude Code on client work.</p>
        </div>
      )}
      <section className="dsec lf-part" aria-labelledby="fin-1">
        <div className="dsec-head"><h2 id="fin-1" className="t-section">Part 1: Theory exam</h2>{theoryPassed && <Badge tone="ok">Passed</Badge>}</div>
        {fin && <p className="t-meta lf-num">{fin.server ? 'Best result' : 'Last attempt'}: {fin.score}/{fin.total} ({Math.round((fin.score / fin.total) * 100)}%), {fin.attempts} attempt(s).</p>}
        {theoryPassed && !fin?.server && <div className="card notice" role="note">You passed before exams were marked by the server. Retake the exam to get a certificate with a credential ID that anyone can verify.</div>}
        {theoryPassed && fin?.server && <div className="lf-act"><LinkButton variant="primary" href={href('certificate', 'final')}><Icon name="award" size={16} />Get your certificate</LinkButton></div>}
        {!started ? (
          <div className="lf-act"><Button variant="primary" onClick={() => { setMark({ state: 'idle' }); setStarted(true); }}>{fin ? 'Retake exam' : 'Start exam'}</Button></div>
        ) : (
          <>
            <Quiz key={String(started)} questions={qs} mode="exam" passPct={fa.passMark} onFinish={(_s, _t, answers) => submitFinal(answers)} />
            {mark.state === 'saving' && <p className="t-meta" role="status">Saving your result...</p>}
            {mark.state === 'ok' && <p className="t-meta" role="status">Your result is saved.</p>}
            {mark.state === 'error' && <div className="card notice" role="alert">{mark.error}</div>}
          </>
        )}
      </section>
      {sfx && (
        <section className="dsec lf-part" aria-labelledby="fin-sf">
          <div className="dsec-head"><h2 id="fin-sf" className="t-section">Part 2: Salesforce exam</h2>{sfPassed && <Badge tone="ok">Passed</Badge>}</div>
          <p className="t-meta">Judgment when Claude Code writes or changes Salesforce work: bulk safety, access, sandboxes, data in prompts, deployment and agents. It assumes you know Apex, Flow and LWC basics.</p>
          {sfFin && <p className="t-meta lf-num">Last attempt: {sfFin.score}/{sfFin.total} ({Math.round((sfFin.score / sfFin.total) * 100)}%), {sfFin.attempts} attempt(s).</p>}
          {!sfStarted ? (
            <div className="lf-act"><Button variant="primary" onClick={() => setSfStarted(true)}>{sfFin ? 'Retake Salesforce exam' : 'Start Salesforce exam'}</Button></div>
          ) : (
            <Quiz key={'sf' + String(sfStarted)} questions={sfQs} mode="exam" passPct={sfx.passMark} onFinish={(s, t) => actions.saveSfFinal(s, t, sfx.passMark)} />
          )}
        </section>
      )}
      <section className="dsec lf-part" aria-labelledby="fin-pr">
        <div className="dsec-head"><h2 id="fin-pr" className="t-section">Part {sfx ? 3 : 2}: Practical tasks</h2>{practicalDone && <Badge tone="ok">Done</Badge>}</div>
        <div className="lf-tasks">
          {tasks.map((t) => {
            const ticks = p.finalPractical[t.id] ?? [];
            return (
              <div key={t.id} className="card lf-task">
                <h3 className="t-card">{t.title}</h3>
                <Rich md={t.brief} />
                <div className="t-meta">Tick each criterion when your work meets it:</div>
                <div>
                  {t.criteria.map((c, i) => (
                    <label key={i} className="checkrow">
                      <input type="checkbox" checked={ticks.includes(i)} onChange={() => actions.togglePractical(t.id, i)} /><span>{c}</span>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
      {level && proof.length > 0 && (
        <section className="dsec lf-part" aria-labelledby="fin-proof">
          <h2 id="fin-proof" className="t-section">Proof from Salesforce and Anthropic</h2>
          <p className="t-meta">These are graded by the providers, not here. Tick them on the <a href={href('salesforce')}>Salesforce page</a> when you earn them.</p>
          <div className="grid c2 lf-proof">
            {proof.map((i) => <div key={i.id} className="t-meta">{p.sf[i.id]?.done ? '✓ ' : '○ '}{i.title}</div>)}
          </div>
        </section>
      )}
      <div className="lf-act"><LinkButton href={href('progress')}>View my progress</LinkButton></div>
    </div>
  );
}
