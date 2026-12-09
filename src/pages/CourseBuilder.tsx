// Course builder for admins: the list of every course (#/build) and the editor (#/build/new, #/build/<slug>).
// The server is the authority on every rule (shared/courses.ts); the editor runs the same check first so a
// mistake shows before anything is sent. Lesson and question ids are kept on every save, so learners keep
// their progress when a published course is edited.
import { useEffect, useMemo, useRef, useState } from 'react';
import { LIMITS, accessOf, kindOf, rightOf, validateCourseInput, type Course, type LessonKind, type CourseLesson, type CourseQuestion, type CourseStatus } from '../../shared/courses';
import { useApi } from '../lib/api';
import { courseContents } from '../lib/people';
import { roleOf, useAuth } from '../lib/auth';
import { href } from '../lib/router';
import { oneOf, orNull, useHashQuery } from '../lib/hashQuery';
import { Badge, Button, Crumbs, LinkButton, PageHead, Rich } from '../ui';
import { ask } from '../ui/confirm';
import { releaseGuard, useUnsavedGuard } from '../lib/unsaved';
import { Icon, type IconName } from '../ui/icons';
import { CourseMembers } from './CourseMembers';
import { MEDIA_ACCEPT, mediaMarkup, sizeLabel } from '../../shared/media';
import { uploadMedia, type StoredMedia } from '../lib/media';
import { parseYouTube, YOUTUBE_HELP } from '../../shared/youtube';
import { YouTubePlayer } from '../components/YouTubePlayer';
import { refreshMenuCourses, type CourseCard } from './Courses';
import { SUBMISSION_LABEL, SUBMISSION_LIMITS, type SubmissionRecord, type SubmissionStatus } from '../../shared/submissions';

const STATUS_TONE = { draft: 'warn', published: 'ok', archived: undefined } as const;
const STATUS_LABEL = { draft: 'Draft', published: 'Published', archived: 'Archived' } as const;
const newId = () => (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, '').slice(0, 8);
const when = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

function AdminsOnly() {
  return <div className="card stack"><b>Only admins can build courses.</b><div><LinkButton href="#/" size="sm">Back to Home</LinkButton></div></div>;
}

/* ---------------- The list ---------------- */
type Filter = 'all' | CourseStatus;

export function CourseBuilderPage({ slug }: { slug?: string }) {
  const auth = useAuth();
  if (roleOf(auth.user) !== 'admin') return <AdminsOnly />;
  if (slug) return <CourseEditor key={slug} slug={slug === 'new' ? null : slug} />;
  return <CourseList />;
}

let listFlash: string | null = null; // shown on the list after a course is deleted

function CourseList() {
  const res = useApi('/api/courses', (j) => (j.courses ?? []) as CourseCard[]);
  const [qs, setQs] = useHashQuery(); // the stat-card filter lives in the URL (#/build?f=draft)
  const f = oneOf<Filter>(qs, 'f', ['all', 'published', 'draft', 'archived'], 'all');
  const setF = (v: Filter) => setQs({ f: orNull(v, 'all') });
  const [note] = useState(listFlash);
  useEffect(() => { listFlash = null; }, []);
  const all = res.state === 'ok' ? res.data : [];
  const count = (s: CourseStatus) => all.filter((c) => c.status === s).length;
  const shown = all.filter((c) => f === 'all' || c.status === f);
  // The numbers double as the filter: click one to see only those courses.
  const stats: { k: Filter; label: string; n: number; icon: IconName; tone: string }[] = [
    { k: 'all', label: 'Total courses', n: all.length, icon: 'layers', tone: 'accent' },
    { k: 'published', label: 'Published', n: count('published'), icon: 'check', tone: 'ok' },
    { k: 'draft', label: 'Drafts', n: count('draft'), icon: 'pencil', tone: 'warn' },
    { k: 'archived', label: 'Archived', n: count('archived'), icon: 'book', tone: 'muted' },
  ];
  return (
    <div className="stack page-gap">
      <PageHead kicker="Manage" title="Course builder" back={{ href: href(), label: 'Home' }}>Write a course, add a quiz, and publish it. Learners see it in their catalog on their next refresh.</PageHead>
      <div className="bld-stats" role="tablist" aria-label="Show courses">
        {stats.map((s) => (
          <button key={s.k} role="tab" aria-selected={f === s.k} className={`card bld-stat ${s.tone}${f === s.k ? ' on' : ''}`} onClick={() => setF(s.k)}>
            <span className="bld-stat-ic" aria-hidden="true"><Icon name={s.icon} size={20} /></span>
            <span className="bld-stat-tx"><b>{res.state === 'ok' ? s.n : '...'}</b><span>{s.label}</span></span>
          </button>
        ))}
      </div>
      <div className="row bld-top">
        <span className="muted small grow">{f === 'all' ? 'Every course' : `${STATUS_LABEL[f as CourseStatus]} courses`}{res.state === 'ok' ? `, ${shown.length}` : ''}</span>
        <LinkButton variant="primary" href={href('build', 'new')}><Icon name="plus" size={16} />New course</LinkButton>
      </div>
      {note && <div className="card bld-msg ok" role="status">{note}</div>}
      {res.state === 'loading' && <div className="bld-grid">{[0, 1, 2].map((i) => <div key={i} className="card skel bld-skel" />)}</div>}
      {res.state === 'error' && <div className="card notice">{res.error}</div>}
      {res.state === 'ok' && shown.length === 0 && <p className="muted">No {f === 'all' ? '' : STATUS_LABEL[f as CourseStatus].toLowerCase() + ' '}courses yet.</p>}
      <ul className="bld-grid">
        {shown.map((c, i) => <BuilderCard key={c.id} c={c} i={i} />)}
      </ul>
    </div>
  );
}

/** A course on the builder list: cover picture, title, author, summary, and its numbers. */
function BuilderCard({ c, i }: { c: CourseCard; i: number }) {
  const title = c.builtin ? 'FDE Program' : c.title;
  const open = c.builtin ? '#/fde' : href('build', c.slug);
  const facts = c.builtin ? 'Nine modules. Content lives in the code.'
    : `${courseContents(c)}${c.quizzes || c.questions ? '' : ', no quiz'}${c.members ? `, ${c.members} assigned` : ''}`;
  return (
    <li className="card bld-card" style={{ ['--i' as string]: i }}>
      <a className="bld-cover" href={open} aria-label={`${c.builtin ? 'Open' : 'Edit'} ${title}`}>
        {c.cover ? <img src={c.cover} alt="" loading="lazy" decoding="async" /> : <span className={`bld-cover-plain t${coverTone(c.id)}`} aria-hidden="true">{title.trim().charAt(0).toUpperCase()}</span>}
        <span className="bld-cover-badges">
          {c.builtin ? <Badge tone="accent">Built in</Badge> : <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge>}
          {c.access === 'assigned' && <Badge tone="info">Assigned only</Badge>}
        </span>
      </a>
      <div className="bld-card-body">
        <a className="bld-card-title" href={open}>{title}</a>
        {c.author && <span className="bld-card-author">{c.author}</span>}
        {c.summary && <p className="bld-card-sum">{c.summary}</p>}
        <span className="bld-card-facts muted small">{facts}{c.builtin ? '' : `. Updated ${when(c.updatedAt)}.`}</span>
      </div>
      <div className="row bld-card-acts">
        <LinkButton size="sm" href={c.builtin ? '#/fde' : href('courses', c.slug)}>View</LinkButton>
        {!c.builtin && <LinkButton size="sm" variant="primary" href={href('build', c.slug)}><Icon name="pencil" size={15} />Edit</LinkButton>}
      </div>
    </li>
  );
}

/** A steady colour for a course with no cover, picked from its id. */
const coverTone = (id: string) => [...id].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7) % 6;

/* ---------------- The editor ---------------- */
interface Draft { title: string; summary: string; lessons: CourseLesson[]; quiz: CourseQuestion[]; passMark: number }
const EMPTY: Draft = { title: '', summary: '', lessons: [], quiz: [], passMark: 70 };
const toDraft = (c: Course): Draft => ({ title: c.title, summary: c.summary, lessons: c.body?.lessons ?? [], quiz: c.body?.quiz ?? [], passMark: c.body?.passMark ?? 70 });
const toInput = (d: Draft) => ({ title: d.title, summary: d.summary, body: { lessons: d.lessons, quiz: d.quiz, passMark: d.passMark } });
const backupKey = (slug: string | null) => `cca-builder:${slug ?? 'new'}`;
let flash: string | null = null; // a message to show after a new course moves to its own address

async function send(method: string, url: string, body: unknown): Promise<{ ok: true; course: Course } | { ok: false; error: string }> {
  try {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: j.error || (r.status === 403 ? 'Only admins can change courses.' : `Could not save (${r.status})`) };
    return { ok: true, course: j.course as Course };
  } catch { return { ok: false, error: 'The server is not reachable. Your changes are kept in this browser; try again.' }; }
}

function CourseEditor({ slug }: { slug: string | null }) {
  const res = useApi(slug ? `/api/courses/${encodeURIComponent(slug)}` : null, (j) => j.course as Course);
  const [course, setCourse] = useState<Course | null>(null);
  const [d, setD] = useState<Draft>(EMPTY);
  const [saved, setSaved] = useState<string>(JSON.stringify(EMPTY));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'err' | 'ok'; text: string } | null>(() =>
    flash ? { tone: flash.startsWith('Draft saved, but') ? 'err' : 'ok', text: flash } : null);
  useEffect(() => { flash = null; }, []);
  const [backup, setBackup] = useState<Draft | null>(null);
  const [ready, setReady] = useState('');  // the backup key whose course has loaded and whose kept draft has been read
  const [open, setOpen] = useState<string | null>(null);
  const media = useApi('/api/admin/media/status', (j) => ({ enabled: !!j.enabled, missing: (j.missing ?? []) as string[] }));
  const [filesTick, setFilesTick] = useState(0);

  // Load the course once, then offer any unsaved work this browser kept for it.
  useEffect(() => {
    const start = (c: Course | null) => {
      const base = c ? toDraft(c) : EMPTY;
      setCourse(c); setD(base); setSaved(JSON.stringify(base));
      try {
        const raw = localStorage.getItem(backupKey(slug));
        if (raw && raw !== JSON.stringify(base)) setBackup(JSON.parse(raw) as Draft);
      } catch { /* ignore */ }
      setReady(backupKey(slug));
    };
    if (!slug) start(null);
    else if (res.state === 'ok') start(res.data);
  }, [slug, res.state]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = JSON.stringify(d) !== saved;
  // Keep unsaved work in this browser, so leaving the page by mistake loses nothing.
  // Not before the load has read the kept draft (it would erase it first), and a kept draft still on offer stays until Restore or Discard.
  useEffect(() => {
    if (ready !== backupKey(slug) || (backup && !dirty)) return;
    try { if (dirty) localStorage.setItem(backupKey(slug), JSON.stringify(d)); else localStorage.removeItem(backupKey(slug)); } catch { /* ignore */ }
  }, [d, dirty, slug, ready, backup]);
  // Leaving with unsaved edits (tab close, a link, Back) asks first; Cancel keeps the edits. No prompt once saved.
  useUnsavedGuard(dirty, { body: `You have unsaved changes to ${d.title.trim() ? `"${d.title.trim()}"` : 'this course'}. A draft copy is kept in this browser, but it will not reach other devices.` });

  const check = useMemo(() => validateCourseInput(toInput(d), newId), [d]);
  const errRef = useRef<HTMLDivElement>(null);
  const say = (tone: 'err' | 'ok', text: string) => { setMsg({ tone, text }); if (tone === 'err') requestAnimationFrame(() => errRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })); };

  if (slug && res.state === 'loading') return <p className="muted">Loading the course...</p>;
  if (slug && res.state === 'error') return <div className="card stack"><b>{res.error === 'not-found' ? 'This course does not exist.' : res.error}</b><div><LinkButton href={href('build')} size="sm">All courses</LinkButton></div></div>;
  if (course?.builtin) return <div className="card stack"><b>The FDE Program is built in and cannot be edited here.</b><div><LinkButton href={href('build')} size="sm">All courses</LinkButton></div></div>;

  const status: CourseStatus = course?.status ?? 'draft';
  const set = (patch: Partial<Draft>) => { setD((x) => ({ ...x, ...patch })); setMsg(null); };

  // Saves the content. Returns the saved course, or null when it failed (the message is shown).
  const save = async (): Promise<Course | null> => {
    if (!check.ok) { say('err', check.error); return null; }
    const r = course ? await send('PUT', `/api/admin/courses/${course.id}`, toInput(d)) : await send('POST', '/api/admin/courses', toInput(d));
    if (!r.ok) { say('err', r.error); return null; }
    const base = toDraft(r.course);
    releaseGuard(); // saved: the code below may move to the new address before this page re-renders as clean
    try { localStorage.removeItem(backupKey(slug)); } catch { /* ignore */ }
    setCourse(r.course); setD(base); setSaved(JSON.stringify(base));
    setFilesTick((t) => t + 1); // which files the saved lessons use may have changed
    return r.course;
  };
  // A new course moves to its own address once the whole action is done; the message carries over.
  const act = (fn: () => Promise<void>) => async () => {
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  };
  const settle = (c: Course, tone: 'ok', text: string) => {
    if (!slug) { flash = text; window.location.replace(href('build', c.slug)); } else say(tone, text);
  };
  const onSave = act(async () => { const c = await save(); if (c) { if (c.status === 'published') refreshMenuCourses(); settle(c, 'ok', c.status === 'published' ? 'Saved. Learners see the change on their next refresh.' : 'Draft saved.'); } });
  const runStatus = (to: CourseStatus) => act(async () => {
    const c = dirty || !course ? await save() : course;
    if (!c) return;
    const r = await send('PATCH', `/api/admin/courses/${c.id}/status`, { status: to });
    if (!r.ok) { if (!slug) { flash = `Draft saved, but not published: ${r.error}`; window.location.replace(href('build', c.slug)); } else say('err', r.error); return; }
    setCourse(r.course);
    refreshMenuCourses();
    settle(r.course, 'ok', to === 'published' ? (accessOf(r.course) === 'assigned' ? 'Published. The people it is assigned to get a notification and an email; nobody else sees it.' : 'Published. Everyone gets a notification, and learners see it in their catalog.') : to === 'archived' ? 'Archived. It is out of the catalog; the link still works.' : 'Moved back to draft. Only admins can see it now.');
  });

  // Archive, Publish and Unpublish ask first; Restore as draft does not.
  const setStatus = (to: CourseStatus) => async () => {
    const ok = to === 'archived' ? await ask({ title: 'Archive this course?', body: 'It leaves the catalog and its quiz closes. People who started it keep their progress and can still read it by link.', confirmLabel: 'Archive', tone: 'danger' })
      : to === 'published' ? await ask({ title: 'Publish this course?', body: (course ? accessOf(course) : 'everyone') === 'assigned' ? 'The people it is assigned to get a notification and an email. Nobody else sees it.' : 'Everyone gets a notification, and learners see it in their catalog.', confirmLabel: 'Publish', tone: 'primary' })
      : status === 'published' ? await ask({ title: 'Unpublish this course?', body: 'It goes back to draft and learners lose access to it. Only admins can see it until you publish it again.', confirmLabel: 'Unpublish', tone: 'danger' })
      : true;
    if (ok) await runStatus(to)();
  };

  const restore = () => { if (backup) { setD(backup); setBackup(null); } };
  const discard = () => { setBackup(null); try { localStorage.removeItem(backupKey(slug)); } catch { /* ignore */ } };

  // Lessons and questions: add, edit, move and remove.
  const editLesson = (id: string, patch: Partial<CourseLesson>) => set({ lessons: d.lessons.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const editQ = (id: string, patch: Partial<CourseQuestion>) => set({ quiz: d.quiz.map((q) => (q.id === id ? { ...q, ...patch } : q)) });
  const move = <T,>(list: T[], i: number, by: number): T[] => { const j = i + by; if (j < 0 || j >= list.length) return list; const n = [...list]; [n[i], n[j]] = [n[j]!, n[i]!]; return n; };
  const addLesson = (kind: LessonKind = 'lesson') => {
    const l: CourseLesson = kind === 'quiz' ? { id: newId(), title: 'Quiz', body: '', kind, questions: [{ id: newId(), q: '', options: ['', ''], answer: -1 }], passMark: 70 }
      : kind === 'assignment' ? { id: newId(), title: 'Assignment', body: '', kind } : { id: newId(), title: '', body: '' };
    set({ lessons: [...d.lessons, l] }); setOpen(l.id);
  };
  const addQ = () => set({ quiz: [...d.quiz, { id: newId(), q: '', options: ['', ''], answer: -1 }] });
  const removeLesson = async (l: CourseLesson) => {
    const live = status === 'published' && course?.body?.lessons.some((x) => x.id === l.id);
    if (!(await ask({ title: `Delete "${l.title || 'this lesson'}"?`, body: live ? 'Learners who finished it will no longer have it counted.' : undefined, confirmLabel: 'Delete', tone: 'danger' }))) return;
    set({ lessons: d.lessons.filter((x) => x.id !== l.id) });
  };
  const removeQ = async (q: CourseQuestion, i: number) => { if (await ask({ title: `Delete question ${i + 1}?`, confirmLabel: 'Delete', tone: 'danger' })) set({ quiz: d.quiz.filter((x) => x.id !== q.id) }); };

  const noAnswer = d.quiz.filter((q) => rightOf(q).length === 0).length;
  const kinds = { quiz: d.lessons.filter((l) => kindOf(l) === 'quiz').length, assignment: d.lessons.filter((l) => kindOf(l) === 'assignment').length };
  return (
    <div className="stack bld-edit">
      <Crumbs items={[{ label: 'Course builder', href: href('build') }, { label: course ? course.title : 'New course' }]} />
      <PageHead kicker={course ? STATUS_LABEL[status] : 'New course'} title={d.title.trim() || 'Untitled course'} />

      <div className="bld-bar" role="toolbar" aria-label="Course actions">
        <span className="bld-state">
          {course ? <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge> : <Badge>Not saved yet</Badge>}
          <span className={`muted small${dirty ? ' bld-dirty' : ''}`} aria-live="polite">{dirty ? 'Unsaved changes' : course ? `Saved ${when(course.updatedAt)}` : ''}</span>
        </span>
        <span className="grow" />
        {course && <LinkButton size="sm" href={href('courses', course.slug)}>{status === 'draft' ? 'Preview' : 'View'}</LinkButton>}
        {status !== 'archived' && course && status === 'published' && <Button size="sm" disabled={busy} onClick={() => void setStatus('draft')()}>Unpublish</Button>}
        {course && status !== 'archived' && <Button size="sm" disabled={busy} onClick={() => void setStatus('archived')()}>Archive</Button>}
        {status === 'archived' && <Button size="sm" disabled={busy} onClick={() => void setStatus('draft')()}>Restore as draft</Button>}
        <Button size="sm" variant={status === 'published' ? 'primary' : undefined} disabled={busy || (!dirty && !!course)} onClick={() => void onSave()}>{busy ? 'Saving...' : status === 'published' ? 'Save changes' : 'Save draft'}</Button>
        {status !== 'published' && <Button size="sm" variant="primary" disabled={busy || d.lessons.length === 0} title={d.lessons.length === 0 ? 'Add at least one lesson first' : undefined} onClick={() => void setStatus('published')()}>Publish</Button>}
      </div>

      <div ref={errRef}>
        {msg && <div className={`card bld-msg ${msg.tone}`} role={msg.tone === 'err' ? 'alert' : 'status'}>{msg.text}</div>}
      </div>
      {backup && (
        <div className="card notice row">
          <span className="grow">This browser kept changes you did not save.</span>
          <Button size="sm" variant="primary" onClick={restore}>Restore them</Button>
          <Button size="sm" onClick={discard}>Discard</Button>
        </div>
      )}
      {status === 'published' && <p className="muted small">This course is live. Saving keeps every learner's progress: lessons and questions keep their ids when you edit or reorder them.</p>}

      <section className="card stack bld-sec" aria-labelledby="bld-details">
        <h2 id="bld-details">Details</h2>
        <label className="bld-field"><span>Title <Count n={d.title.trim().length} max={LIMITS.title} /></span>
          <input type="text" value={d.title} maxLength={LIMITS.title} onChange={(e) => set({ title: e.target.value })} placeholder="For example: Security basics" />
        </label>
        <label className="bld-field"><span>Summary <Count n={d.summary.trim().length} max={LIMITS.summary} /></span>
          <textarea value={d.summary} maxLength={LIMITS.summary} rows={2} onChange={(e) => set({ summary: e.target.value })} placeholder="One or two sentences shown on the course card" />
        </label>
        {course && <p className="muted small">Link: <a href={href('courses', course.slug)}>#/courses/{course.slug}</a>. It stays the same when you rename the course.</p>}
      </section>

      {course && media.state === 'ok' && <CoverPicker course={course} enabled={media.data.enabled} onChange={(cover) => { setCourse({ ...course, cover }); setFilesTick((t) => t + 1); }} />}

      {course
        ? <CourseMembers courseId={course.id} title={course.title} status={status} access={accessOf(course)} onAccess={(a) => setCourse({ ...course, access: a })} />
        : <section className="card stack bld-sec"><h2>Who can take it</h2><p className="muted small">Save the draft first. Then you can keep the course to the people you assign it to, and assign it.</p></section>}

      <section className="card stack bld-sec" aria-labelledby="bld-lessons">
        <div className="row"><h2 id="bld-lessons" className="grow">Lessons <span className="count">{d.lessons.length}</span></h2>
          {(kinds.quiz > 0 || kinds.assignment > 0) && <span className="muted small">{[kinds.quiz && `${kinds.quiz} quiz${kinds.quiz === 1 ? '' : 'zes'}`, kinds.assignment && `${kinds.assignment} assignment${kinds.assignment === 1 ? '' : 's'}`].filter(Boolean).join(', ')} among them</span>}</div>
        {d.lessons.length === 0 ? <p className="muted">No lessons yet. A course needs at least one lesson before it can be published.</p>
          : <p className="muted small">Put a quiz after the lessons it checks, and an assignment where learners should hand in work. Learners go through the steps in this order.</p>}
        <ol className="bld-items">
          {d.lessons.map((l, i) => (
            <LessonEditor key={l.id} l={l} i={i} n={d.lessons.length} open={open === l.id} onOpen={() => setOpen(open === l.id ? null : l.id)}
              courseId={course?.id ?? null} storage={media.state === 'ok' ? media.data.enabled : null} onUploaded={() => setFilesTick((t) => t + 1)}
              onChange={(patch) => editLesson(l.id, patch)} onMove={(by) => set({ lessons: move(d.lessons, i, by) })} onRemove={() => removeLesson(l)} />
          ))}
        </ol>
        <div className="row">
          <Button size="sm" disabled={d.lessons.length >= LIMITS.lessons} onClick={() => addLesson()}><Icon name="plus" size={15} />Add lesson</Button>
          <Button size="sm" variant="ghost" disabled={d.lessons.length >= LIMITS.lessons} onClick={() => addLesson('quiz')}><Icon name="help" size={15} />Add quiz</Button>
          <Button size="sm" variant="ghost" disabled={d.lessons.length >= LIMITS.lessons} onClick={() => addLesson('assignment')}><Icon name="pencil" size={15} />Add assignment</Button>
        </div>
      </section>

      {course && kinds.assignment > 0 && <HandIns courseId={course.id} />}

      {course && media.state === 'ok' && <CourseFiles courseId={course.id} enabled={media.data.enabled} missing={media.data.missing} tick={filesTick} />}

      <section className="card stack bld-sec" aria-labelledby="bld-quiz">
        <div className="row">
          <h2 id="bld-quiz" className="grow">Quiz <span className="count">{d.quiz.length}</span></h2>
          <label className="row bld-pass">Pass mark
            <input className="input" type="number" min={0} max={100} step={5} value={d.passMark} onChange={(e) => set({ passMark: e.target.value === '' ? 0 : Number(e.target.value) })} aria-label="Pass mark in percent" />%
          </label>
        </div>
        <p className="muted small">{d.quiz.length === 0 ? 'Optional. Without questions the course is done when every lesson is read.' : `Learners pass with ${d.passMark}% or more. Answers are marked on the server and never sent to learners.`}{noAnswer > 0 && <> <span className="warnText">{noAnswer} question{noAnswer === 1 ? '' : 's'} still need{noAnswer === 1 ? 's' : ''} a right answer.</span></>}</p>
        <ol className="bld-items">
          {d.quiz.map((q, i) => (
            <QuestionEditor key={q.id} q={q} i={i} n={d.quiz.length} onChange={(patch) => editQ(q.id, patch)} onMove={(by) => set({ quiz: move(d.quiz, i, by) })} onRemove={() => removeQ(q, i)} />
          ))}
        </ol>
        <div><Button size="sm" disabled={d.quiz.length >= LIMITS.questions} onClick={addQ}><Icon name="plus" size={15} />Add question</Button></div>
      </section>

      {!check.ok && dirty && <p className="muted small" role="note">Before saving: <span className="warnText">{check.error}</span></p>}

      {course && <DeleteCourse course={course} onDeleted={() => { releaseGuard(); try { localStorage.removeItem(backupKey(slug)); } catch { /* ignore */ } }} />}
    </div>
  );
}

/**
 * Deletes the course for good, after the admin types its title. Archive is the gentle option and is offered first;
 * certificates already earned stay valid.
 */
function DeleteCourse({ course, onDeleted }: { course: Course; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const match = typed.trim() === course.title;
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/admin/courses/${course.id}`, { method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: typed.trim() }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error || `Could not delete (${r.status})`); return; }
      onDeleted();
      refreshMenuCourses();
      listFlash = `Deleted ${course.title}${j.files ? ` and its ${j.files} file${j.files === 1 ? '' : 's'}` : ''}.`;
      window.location.replace(href('build'));
    } catch { setErr('The server is not reachable. Nothing was deleted.'); } finally { setBusy(false); }
  };
  return (
    <section className="card stack bld-sec bld-danger" aria-labelledby="bld-delete">
      <h2 id="bld-delete">Delete this course</h2>
      <p className="muted small">Removes the course, its lessons and quiz, who it is assigned to, its due dates and its uploaded files, for everyone. This cannot be undone. Certificates people already earned stay valid. {course.status !== 'archived' && 'To only take it out of the catalog, use Archive instead.'}</p>
      {!open ? <div><Button size="sm" className="bld-del" onClick={() => setOpen(true)}><Icon name="trash" size={15} />Delete course</Button></div> : (
        <div className="stack">
          <label className="bld-field"><span><span>Type the course title to confirm: <b>{course.title}</b></span></span>
            <input type="text" value={typed} autoFocus onChange={(e) => setTyped(e.target.value)} aria-label="Course title, to confirm deleting" onKeyDown={(e) => { if (e.key === 'Enter' && match && !busy) void go(); if (e.key === 'Escape') setOpen(false); }} />
          </label>
          <div className="row">
            <Button size="sm" className="bld-del solid" disabled={!match || busy} onClick={() => void go()}>{busy ? 'Deleting...' : 'Delete for good'}</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setOpen(false); setTyped(''); setErr(null); }}>Cancel</Button>
          </div>
        </div>
      )}
      {err && <p className="small warnText" role="alert">{err}</p>}
    </section>
  );
}

function Count({ n, max }: { n: number; max: number }) {
  return <small className={`muted bld-count${n > max * 0.9 ? ' warnText' : ''}`}>{n}/{max}</small>;
}

function MoveButtons({ i, n, what, onMove, onRemove }: { i: number; n: number; what: string; onMove: (by: number) => void; onRemove: () => void }) {
  return (
    <span className="bld-move">
      <button type="button" className="iconbtn" disabled={i === 0} onClick={() => onMove(-1)} aria-label={`Move ${what} ${i + 1} up`} title="Move up"><Icon name="up" size={16} /></button>
      <button type="button" className="iconbtn" disabled={i === n - 1} onClick={() => onMove(1)} aria-label={`Move ${what} ${i + 1} down`} title="Move down"><Icon name="down" size={16} /></button>
      <button type="button" className="iconbtn bld-del" onClick={onRemove} aria-label={`Delete ${what} ${i + 1}`} title="Delete"><Icon name="trash" size={16} /></button>
    </span>
  );
}

function LessonEditor({ l, i, n, open, onOpen, onChange, onMove, onRemove, courseId, storage, onUploaded }: {
  l: CourseLesson; i: number; n: number; open: boolean; onOpen: () => void;
  onChange: (p: Partial<CourseLesson>) => void; onMove: (by: number) => void; onRemove: () => void;
  courseId: string | null; storage: boolean | null; onUploaded: () => void;
}) {
  const [preview, setPreview] = useState(false);
  const text = useRef<HTMLTextAreaElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const [up, setUp] = useState<{ name: string; pct: number } | null>(null);
  const [upErr, setUpErr] = useState<string | null>(null);
  const cancel = useRef<AbortController | null>(null);
  const body = useRef(l.body);
  body.current = l.body;
  // Puts a media line where the cursor is, on its own paragraph.
  const insert = (line: string) => {
    const t = text.current, cur = body.current;
    const at = t && document.activeElement === t ? t.selectionStart : t?.selectionStart ?? cur.length;
    const before = cur.slice(0, at).replace(/\s+$/, ''), after = cur.slice(at).replace(/^\s+/, '');
    const next = `${before}${before ? '\n\n' : ''}${line}${after ? '\n\n' + after : '\n'}`;
    if (next.length > LIMITS.lessonBody) { setUpErr('The lesson text is full, so the file was uploaded but not added. Shorten the text, then add it from Files in this course.'); return; }
    body.current = next;
    onChange({ body: next });
  };
  const onFiles = async (files: FileList | null) => {
    if (!files?.length || !courseId) return;
    setUpErr(null); setPreview(false);
    for (const f of Array.from(files)) {
      const ctl = new AbortController(); cancel.current = ctl;
      setUp({ name: f.name, pct: 0 });
      try {
        const m = await uploadMedia(courseId, f, (pct) => setUp({ name: f.name, pct }), ctl.signal);
        insert(mediaMarkup(m));
        onUploaded();
      } catch (e) { setUpErr(e instanceof Error ? e.message : String(e)); break; }
    }
    setUp(null); cancel.current = null;
    if (pick.current) pick.current.value = '';
  };
  const k = kindOf(l);
  const videoBad = !!l.video?.trim() && !parseYouTube(l.video);
  const qs = l.questions ?? [];
  const editQ = (id: string, patch: Partial<CourseQuestion>) => onChange({ questions: qs.map((q) => (q.id === id ? { ...q, ...patch } : q)) });
  const moveQ = (j: number, by: number) => { const t = j + by; if (t < 0 || t >= qs.length) return; const list = [...qs]; [list[j], list[t]] = [list[t]!, list[j]!]; onChange({ questions: list }); };
  const qMissing = qs.filter((q) => rightOf(q).length === 0).length;
  const what = k === 'quiz' ? 'Quiz' : k === 'assignment' ? 'Assignment' : 'Lesson';
  const addTitle = !courseId ? 'Save the draft first, then add files' : storage === false ? 'File storage is not set up yet' : 'Add a picture, video, audio or document';
  return (
    <li className={`bld-item-ed${open ? ' open' : ''}`}>
      <div className="bld-ihead">
        <span className={`bld-n${k !== 'lesson' ? ` k-${k}` : ''}`} aria-hidden="true">{k === 'quiz' ? <Icon name="help" size={15} /> : k === 'assignment' ? <Icon name="pencil" size={14} /> : i + 1}</span>
        <input type="text" value={l.title} maxLength={LIMITS.lessonTitle} onChange={(e) => onChange({ title: e.target.value })} placeholder={`${what} ${i + 1} title`} aria-label={`${what} ${i + 1} title`} />
        <button type="button" className="btn sm ghost" onClick={onOpen} aria-expanded={open}>{open ? 'Close' : k === 'quiz' ? 'Edit questions' : k === 'assignment' ? 'Edit task' : l.body.trim() ? 'Edit text' : 'Write'}</button>
        <MoveButtons i={i} n={n} what={what.toLowerCase()} onMove={onMove} onRemove={onRemove} />
      </div>
      {!open && k === 'quiz' && <p className="muted small bld-snip">Quiz, {qs.length} question{qs.length === 1 ? '' : 's'}, pass with {l.passMark ?? 70}%.{qMissing > 0 && <> <span className="warnText">{qMissing} without a right answer.</span></>}</p>}
      {!open && k !== 'quiz' && (l.body.trim() || l.video) && <p className="muted small bld-snip">{k === 'assignment' ? 'Assignment. ' : ''}{l.video ? 'Has a video. ' : ''}{l.body.trim().slice(0, 140)}{l.body.trim().length > 140 ? '...' : ''}</p>}
      {open && k === 'quiz' && (
        <div className="stack bld-body">
          <label className="stack"><span className="small"><b>Intro</b> <span className="muted">(optional) shown above the questions</span></span>
            <textarea className="bld-text" rows={3} value={l.body} maxLength={LIMITS.lessonBody} onChange={(e) => onChange({ body: e.target.value })} aria-label={`Quiz ${i + 1} intro`} placeholder="What this quiz checks" /></label>
          <div className="row"><label className="row bld-pass">Pass mark
            <input className="input" type="number" min={1} max={100} step={5} value={l.passMark ?? 70} onChange={(e) => onChange({ passMark: Math.max(1, Math.min(100, Math.round(Number(e.target.value) || 0))) })} aria-label={`Quiz ${i + 1} pass mark in percent`} />%
          </label><span className="muted small">The step counts as done once the learner passes.</span></div>
          {qMissing > 0 && <p className="small warnText">{qMissing} question{qMissing === 1 ? '' : 's'} still need{qMissing === 1 ? 's' : ''} a right answer.</p>}
          <ol className="bld-items">
            {qs.map((q, j) => (
              <QuestionEditor key={q.id} q={q} i={j} n={qs.length} onChange={(patch) => editQ(q.id, patch)} onMove={(by) => moveQ(j, by)}
                onRemove={async () => { if (await ask({ title: `Delete question ${j + 1}?`, confirmLabel: 'Delete', tone: 'danger' })) onChange({ questions: qs.filter((x) => x.id !== q.id) }); }} />
            ))}
          </ol>
          <div><Button size="sm" disabled={qs.length >= LIMITS.questions} onClick={() => onChange({ questions: [...qs, { id: newId(), q: '', options: ['', ''], answer: -1 }] })}><Icon name="plus" size={15} />Add question</Button></div>
        </div>
      )}
      {open && k !== 'quiz' && (
        <div className="stack bld-body">
          {k === 'assignment' && <p className="muted small">Write the task below. Learners hand in a written answer or a link, and you review it from this course.</p>}
          {k === 'lesson' && <label className="bld-video">
            <span className="small"><b>Video</b> <span className="muted">(optional) YouTube link, shown above the lesson text</span></span>
            <input type="url" inputMode="url" value={l.video ?? ''} maxLength={300} placeholder="https://youtu.be/..." aria-invalid={videoBad}
              onChange={(e) => onChange({ video: e.target.value })} aria-label={`Lesson ${i + 1} YouTube video link`} />
            {videoBad ? <span className="small warnText" role="alert">That is not a link to one YouTube video. {YOUTUBE_HELP}</span>
              : !l.video?.trim() && <span className="muted small">{YOUTUBE_HELP}</span>}
          </label>}
          <div className="row">
            <div className="bld-filter sm" role="tablist" aria-label="Lesson text view">
              <button role="tab" aria-selected={!preview} className={!preview ? 'on' : ''} onClick={() => setPreview(false)}>Write</button>
              <button role="tab" aria-selected={preview} className={preview ? 'on' : ''} onClick={() => setPreview(true)}>Preview</button>
            </div>
            <span className="grow" />
            <input ref={pick} type="file" hidden multiple accept={MEDIA_ACCEPT} onChange={(e) => void onFiles(e.target.files)} />
            <Button size="sm" disabled={!courseId || !storage || !!up} title={addTitle} onClick={() => pick.current?.click()}><Icon name="plus" size={15} />Picture, video or file</Button>
            <Count n={l.body.length} max={LIMITS.lessonBody} />
          </div>
          {up && (
            <div className="bld-up" role="status" aria-live="polite">
              <span className="grow">Uploading {up.name}</span><b>{up.pct}%</b>
              <button type="button" className="admlink" onClick={() => cancel.current?.abort()}>Cancel</button>
              <span className="bld-upbar" style={{ ['--p' as string]: `${up.pct}%` }} aria-hidden="true" />
            </div>
          )}
          {upErr && <p className="small warnText" role="alert">{upErr}</p>}
          {storage === false && <p className="muted small">Uploading pictures, videos and files needs file storage, which is not set up yet (see "Lesson media" in the README). A YouTube video above works without it.</p>}
          {preview
            ? <div className="bld-preview stack">{l.video && !videoBad && <YouTubePlayer url={l.video} title={l.title || `Lesson ${i + 1}`} />}{l.body.trim() ? <Rich md={l.body} /> : !l.video && <p className="muted">Nothing to preview yet.</p>}</div>
            : <textarea ref={text} className="bld-text" value={l.body} maxLength={LIMITS.lessonBody} rows={10} onChange={(e) => onChange({ body: e.target.value })} aria-label={`${what} ${i + 1} text`}
                placeholder={k === 'assignment' ? 'Describe the task: what to do, what to hand in, and how it will be reviewed.' : 'Write the lesson. A blank line starts a new paragraph.\n\n## A heading\n- a list item\n**bold**, `code` and [a link](https://example.com)\n\n```\na block of code\n```'} />}
          <p className="muted small">Formatting: <code>## heading</code>, <code>- list</code>, <code>1. steps</code>, <code>**bold**</code>, <code>`code`</code>, <code>[text](https://...)</code>, and <code>```</code> lines around a block of code. A file you add shows as a line like <code>![caption](media:...)</code>: edit the caption between the brackets, or move the line.</p>
        </div>
      )}
    </li>
  );
}

function QuestionEditor({ q, i, n, onChange, onMove, onRemove }: {
  q: CourseQuestion; i: number; n: number; onChange: (p: Partial<CourseQuestion>) => void; onMove: (by: number) => void; onRemove: () => void;
}) {
  const right = rightOf(q);
  const missing = right.length === 0;
  const setOpt = (k: number, v: string) => onChange({ options: q.options.map((o, j) => (j === k ? v : o)) });
  const shift = (x: number, k: number) => (x === k ? -1 : x > k ? x - 1 : x);
  const dropOpt = (k: number) => onChange({ options: q.options.filter((_, j) => j !== k), answer: shift(q.answer, k), ...(q.multi ? { answers: right.map((x) => shift(x, k)).filter((x) => x >= 0) } : {}) });
  const toggleRight = (k: number) => { const next = right.includes(k) ? right.filter((x) => x !== k) : [...right, k].sort((a, b) => a - b); onChange({ answers: next, answer: next[0] ?? -1 }); };
  const setMulti = (on: boolean) => onChange(on ? { multi: true, answers: right, answer: right[0] ?? -1 } : { multi: undefined, answers: undefined, answer: right[0] ?? -1 });
  return (
    <li className="bld-item-ed open">
      <div className="bld-ihead">
        <span className="bld-n" aria-hidden="true">{i + 1}</span>
        <input type="text" value={q.q} maxLength={LIMITS.question} onChange={(e) => onChange({ q: e.target.value })} placeholder="The question" aria-label={`Question ${i + 1}`} />
        <MoveButtons i={i} n={n} what="question" onMove={onMove} onRemove={onRemove} />
      </div>
      <fieldset className="bld-opts">
        <legend className="muted small">Options: {q.multi ? 'tick every right one' : 'pick the right one'}{missing && <> <Badge tone="warn">No right answer yet</Badge></>}</legend>
        <label className="row small bld-multi"><input type="checkbox" checked={!!q.multi} onChange={(e) => setMulti(e.target.checked)} />Several right answers (learners select all that apply)</label>
        {q.options.map((o, k) => (
          <div key={k} className={`bld-opt${right.includes(k) ? ' right' : ''}`}>
            {q.multi
              ? <input type="checkbox" checked={right.includes(k)} onChange={() => toggleRight(k)} aria-label={`Option ${k + 1} is a right answer`} />
              : <input type="radio" name={`ans-${q.id}`} checked={q.answer === k} onChange={() => onChange({ answer: k })} aria-label={`Option ${k + 1} is the right answer`} />}
            <input type="text" value={o} maxLength={LIMITS.option} onChange={(e) => setOpt(k, e.target.value)} placeholder={`Option ${k + 1}`} aria-label={`Question ${i + 1}, option ${k + 1}`} />
            <button type="button" className="iconbtn" disabled={q.options.length <= 2} onClick={() => dropOpt(k)} aria-label={`Remove option ${k + 1}`} title="Remove option"><Icon name="x" size={15} /></button>
          </div>
        ))}
        {q.options.length < LIMITS.options && <div><Button size="sm" variant="ghost" onClick={() => onChange({ options: [...q.options, ''] })}><Icon name="plus" size={15} />Add option</Button></div>}
      </fieldset>
    </li>
  );
}

type HandIn = SubmissionRecord & { lessonTitle: string; name: string; email: string; reviewer: string | null };

/** Assignment hand-ins of this course: waiting ones first, each with accept or ask for changes. */
function HandIns({ courseId }: { courseId: string }) {
  const list = useApi(`/api/admin/courses/${courseId}/submissions`, (j) => (j.submissions ?? []) as HandIn[]);
  const [show, setShow] = useState<'waiting' | 'all'>('waiting');
  const all = list.state === 'ok' ? list.data : [];
  const waiting = all.filter((x) => x.status === 'submitted');
  const rows = (show === 'waiting' ? waiting : all).slice().sort((a, b) => (a.status === 'submitted' ? 0 : 1) - (b.status === 'submitted' ? 0 : 1) || b.submittedAt - a.submittedAt);
  return (
    <section className="card stack bld-sec" aria-labelledby="bld-handins">
      <div className="row">
        <h2 id="bld-handins" className="grow">Assignment hand-ins <span className="count">{all.length}</span></h2>
        <div className="bld-filter sm" role="tablist" aria-label="Which hand-ins">
          <button role="tab" aria-selected={show === 'waiting'} className={show === 'waiting' ? 'on' : ''} onClick={() => setShow('waiting')}>Waiting ({waiting.length})</button>
          <button role="tab" aria-selected={show === 'all'} className={show === 'all' ? 'on' : ''} onClick={() => setShow('all')}>All</button>
        </div>
      </div>
      {list.state === 'loading' && <p className="muted small">Loading...</p>}
      {list.state === 'error' && <p className="small warnText">{list.error}</p>}
      {list.state === 'ok' && rows.length === 0 && <p className="muted small">{show === 'waiting' ? 'Nothing waiting for review.' : 'No hand-ins yet. Learners hand in from the assignment step of the course.'}</p>}
      <ul className="handins">{rows.map((x) => <HandInRow key={`${x.userId}:${x.lessonId}`} x={x} courseId={courseId} onDone={list.reload} />)}</ul>
    </section>
  );
}

function HandInRow({ x, courseId, onDone }: { x: HandIn; courseId: string; onDone: () => void }) {
  const [open, setOpen] = useState(x.status === 'submitted');
  const [feedback, setFeedback] = useState(x.feedback ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const review = async (status: Exclude<SubmissionStatus, 'submitted'>) => {
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/admin/courses/${courseId}/submissions/${encodeURIComponent(x.userId)}/${encodeURIComponent(x.lessonId)}`, {
        method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status, feedback }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error || `Could not save (${r.status})`); return; }
      onDone();
    } catch { setErr('The server is not reachable. Try again.'); }
    finally { setBusy(false); }
  };
  return (
    <li className={`handin ${x.status}`}>
      <button type="button" className="handin-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="grow"><b>{x.name}</b> <span className="muted small">{x.lessonTitle}</span></span>
        <span className="muted small">{new Date(x.submittedAt).toLocaleDateString()}{x.attempts > 1 ? `, attempt ${x.attempts}` : ''}</span>
        <Badge tone={x.status === 'reviewed' ? 'ok' : x.status === 'redo' ? 'warn' : undefined}>{SUBMISSION_LABEL[x.status]}</Badge>
      </button>
      {open && (
        <div className="stack handin-body">
          {x.text && <p className="asg-text">{x.text}</p>}
          {x.link && <a href={x.link} target="_blank" rel="noreferrer">{x.link}</a>}
          {x.reviewer && x.status !== 'submitted' && <span className="muted small">Reviewed by {x.reviewer}{x.reviewedAt ? ` on ${new Date(x.reviewedAt).toLocaleDateString()}` : ''}.</span>}
          <label className="stack"><span className="small"><b>Feedback</b> <span className="muted">(needed when asking for changes)</span></span>
            <textarea className="bld-text" rows={3} value={feedback} maxLength={SUBMISSION_LIMITS.feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="What was good, what to change" /></label>
          <div className="row">
            <Button size="sm" variant="primary" disabled={busy} onClick={() => void review('reviewed')}><Icon name="check" size={15} />Accept</Button>
            <Button size="sm" disabled={busy || !feedback.trim()} title={!feedback.trim() ? 'Write what to change first' : undefined} onClick={() => void review('redo')}>Ask for changes</Button>
            {err && <span className="small warnText" role="alert">{err}</span>}
          </div>
        </div>
      )}
    </li>
  );
}

/** Every file uploaded for this course, which lessons use them, and delete for the unused ones. */
function CourseFiles({ courseId, enabled, missing, tick }: { courseId: string; enabled: boolean; missing: string[]; tick: number }) {
  const files = useApi(`/api/admin/courses/${courseId}/media?t=${tick}`, (j) => (j.media ?? []) as StoredMedia[]);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const list = files.state === 'ok' ? files.data : [];
  const total = list.reduce((a, m) => a + m.size, 0);
  const del = async (m: StoredMedia) => {
    if (!(await ask({ title: `Delete ${m.name} from storage?`, body: 'This cannot be undone.', confirmLabel: 'Delete', tone: 'danger' }))) return;
    setErr(null);
    const r = await fetch(`/api/admin/media/${m.id}`, { method: 'DELETE', credentials: 'same-origin' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setErr(j.error || `Could not delete (${r.status})`); else files.reload();
  };
  const copy = async (m: StoredMedia) => { try { await navigator.clipboard.writeText(mediaMarkup(m)); setCopied(m.id); setTimeout(() => setCopied(null), 1500); } catch { setErr('Could not copy. Select the line in a lesson instead.'); } };
  return (
    <section className="card stack bld-sec" aria-labelledby="bld-files">
      <div className="row"><h2 id="bld-files" className="grow">Files in this course <span className="count">{list.length}</span></h2>{total > 0 && <span className="muted small">{sizeLabel(total)} in storage</span>}</div>
      {!enabled ? <p className="muted small">File storage is not set up yet{missing.length ? ` (missing: ${missing.join(', ')})` : ''}. Pictures, videos and documents can be added once it is.</p>
        : list.length === 0 ? <p className="muted small">No files yet. Open a lesson and use Picture, video or file.</p>
        : (
          <ul className="bld-files">
            {list.map((m) => (
              <li key={m.id}>
                <span className="bld-fkind" aria-hidden="true">{m.kind === 'image' ? 'IMG' : m.kind === 'video' ? 'VID' : m.kind === 'audio' ? 'AUD' : 'DOC'}</span>
                <span className="bld-fname"><a href={`/api/media/${m.id}`} target="_blank" rel="noreferrer">{m.name}</a><small className="muted">{sizeLabel(m.size)}</small></span>
                {m.used ? <Badge tone="ok">In a lesson</Badge> : <Badge>Not used</Badge>}
                <button type="button" className="admlink" onClick={() => void copy(m)}>{copied === m.id ? 'Copied' : 'Copy line'}</button>
                {!m.used && <button type="button" className="admlink" onClick={() => void del(m)}>Delete</button>}
              </li>
            ))}
          </ul>
        )}
      {err && <p className="small warnText" role="alert">{err}</p>}
      <p className="muted small">"In a lesson" counts saved lessons; save the course after adding or removing a file.</p>
    </section>
  );
}

/** The picture on the course card. It is uploaded like any other file of the course, then chosen as the cover. */
function CoverPicker({ course, enabled, onChange }: { course: Course; enabled: boolean; onChange: (cover: string | null) => void }) {
  const [pct, setPct] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const set = async (mediaId: string | null) => {
    const r = await fetch(`/api/admin/courses/${course.id}/cover`, { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mediaId }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Could not change the cover (${r.status})`);
    onChange(mediaId);
    refreshMenuCourses();
  };
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setErr(null);
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') { setErr('Pick a picture: PNG, JPEG, GIF or WebP.'); return; }
    try {
      setPct(0);
      const m = await uploadMedia(course.id, file, setPct);
      await set(m.id);
    } catch (e) { setErr((e as Error).message); } finally { setPct(null); if (input.current) input.current.value = ''; }
  };
  const remove = async () => { setErr(null); try { await set(null); } catch (e) { setErr((e as Error).message); } };
  return (
    <section className="card stack bld-sec" aria-labelledby="bld-cover">
      <h2 id="bld-cover">Cover picture</h2>
      <div className="bld-cover-edit">
        <div className="bld-cover bld-cover-prev">
          {course.cover ? <img src={`/api/media/${course.cover}`} alt="The current cover" /> : <span className={`bld-cover-plain t${coverTone(course.id)}`} aria-hidden="true">{course.title.trim().charAt(0).toUpperCase()}</span>}
          {pct !== null && <span className="bld-cover-up" role="status">Uploading {pct}%</span>}
        </div>
        <div className="stack bld-cover-side">
          <p className="muted small">Shown on the course card. A wide picture works best, about 1200 by 600 pixels, up to 10 MB.</p>
          {!enabled ? <p className="muted small">File storage is not set up yet, so a cover cannot be uploaded.</p> : (
            <div className="row">
              <input ref={input} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => void pick(e.target.files?.[0])} />
              <Button size="sm" variant="primary" disabled={pct !== null} onClick={() => input.current?.click()}>{course.cover ? 'Replace picture' : 'Upload picture'}</Button>
              {course.cover && <Button size="sm" disabled={pct !== null} onClick={() => void remove()}>Remove</Button>}
            </div>
          )}
          {err && <p className="small warnText" role="alert">{err}</p>}
        </div>
      </div>
    </section>
  );
}
