// Course builder for admins: the list of every course (#/build) and the editor (#/build/new, #/build/<slug>).
// The server is the authority on every rule (shared/courses.ts); the editor runs the same check first so a
// mistake shows before anything is sent. Lesson and question ids are kept on every save, so learners keep
// their progress when a published course is edited.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { LIMITS, accessOf, kindOf, rightOf, validateCourseInput, type Course, type FinalAssessment, type LessonKind, type CourseLesson, type CourseQuestion, type CourseStatus } from '../../shared/courses';
import { useApi } from '../lib/api';
import { courseContents } from '../lib/people';
import { roleOf, useAuth } from '../lib/auth';
import { href } from '../lib/router';
import { oneOf, orNull, useHashQuery, useQueryText } from '../lib/hashQuery';
import { templateById, TEMPLATES, type TemplateId, type TemplateShape } from '../../shared/certTemplates';
import { Badge, Button, EmptyState, IconButton, LinkButton, PageHead, Rich, SearchSelect, Skeleton } from '../ui';
import { ask } from '../ui/confirm';
import { releaseGuard, useUnsavedGuard } from '../lib/unsaved';
import { Icon, type IconName } from '../ui/icons';
import { CourseLearners } from './CourseLearners';
import { CourseMembers } from './CourseMembers';
import { MEDIA_ACCEPT, mediaMarkup, sizeLabel } from '../../shared/media';
import { uploadMedia, type StoredMedia } from '../lib/media';
import { parseYouTube, YOUTUBE_HELP } from '../../shared/youtube';
import { YouTubePlayer } from '../components/YouTubePlayer';
import { refreshMenuCourses, type CourseCard } from './Courses';
import { HandInRow, type HandIn } from '../components/HandInReview';
import { Fold } from '../components/Fold';

const STATUS_TONE = { draft: 'warn', published: 'ok', archived: undefined } as const;
const STATUS_LABEL = { draft: 'Draft', published: 'Published', archived: 'Archived' } as const;
const newId = () => (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, '').slice(0, 8);
const blankQ = (): CourseQuestion => ({ id: newId(), q: '', options: ['', ''], answer: -1 });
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
  const [q, setQ] = useQueryText('q'); // the search text lives in the URL too (#/build?q=security)
  const [note] = useState(listFlash);
  useEffect(() => { listFlash = null; }, []);
  const all = res.state === 'ok' ? res.data : [];
  const count = (s: CourseStatus) => all.filter((c) => c.status === s).length;
  const needle = q.trim().toLowerCase();
  const shown = all.filter((c) => (f === 'all' || c.status === f) && (!needle || c.title.toLowerCase().includes(needle)));
  // The numbers double as the filter: click one to see only those courses.
  const stats: { k: Filter; label: string; n: number; icon: IconName; tone: string }[] = [
    { k: 'all', label: 'Total courses', n: all.length, icon: 'layers', tone: 'accent' },
    { k: 'published', label: 'Published', n: count('published'), icon: 'check', tone: 'ok' },
    { k: 'draft', label: 'Drafts', n: count('draft'), icon: 'pencil', tone: 'warn' },
    { k: 'archived', label: 'Archived', n: count('archived'), icon: 'book', tone: 'muted' },
  ];
  return (
    <div className="stack page-gap">
      <PageHead kicker="Manage" title="Course builder">Write a course, add a quiz, and publish it. Learners see it in their catalog on their next refresh.</PageHead>
      <div className="bld-stats" role="group" aria-label="Show courses">
        {stats.map((s) => (
          <button key={s.k} aria-pressed={f === s.k} className={`card bld-stat ${s.tone}${f === s.k ? ' on' : ''}`} onClick={() => setF(s.k)}>
            <span className="bld-stat-ic" aria-hidden="true"><Icon name={s.icon} size={20} /></span>
            <span className="bld-stat-tx"><b>{res.state === 'ok' ? s.n : '...'}</b><span>{s.label}</span></span>
          </button>
        ))}
      </div>
      <div className="row bld-top">
        <input className="input catq" type="search" placeholder="Search courses" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search courses by title" />
        <span className="muted small grow">{f === 'all' ? 'Every course' : `${STATUS_LABEL[f as CourseStatus]} courses`}{res.state === 'ok' ? `, ${shown.length}` : ''}</span>
        <LinkButton variant="primary" href={href('build', 'new')}><Icon name="plus" size={16} />New course</LinkButton>
      </div>
      {note && <div className="card bld-msg ok" role="status">{note}</div>}
      {res.state === 'loading' && <div className="bld-grid">{[0, 1, 2].map((i) => <Skeleton key={i} className="card bld-skel" lines={4} />)}</div>}
      {res.state === 'error' && <div className="card notice">{res.error}</div>}
      {res.state === 'ok' && shown.length === 0 && <EmptyState title={needle ? `No ${f === 'all' ? '' : STATUS_LABEL[f as CourseStatus].toLowerCase() + ' '}courses match "${q.trim()}".` : `No ${f === 'all' ? '' : STATUS_LABEL[f as CourseStatus].toLowerCase() + ' '}courses yet.`} />}
      <ul className="bld-grid">
        {shown.map((c, i) => <BuilderCard key={c.id} c={c} i={i} />)}
      </ul>
    </div>
  );
}

/** A course on the builder list: cover picture, title, author, summary, and its numbers. */
function BuilderCard({ c, i }: { c: CourseCard; i: number }) {
  const title = c.title;
  const open = href('build', c.slug);
  const facts = `${courseContents(c)}${c.quizzes || c.questions ? '' : ', no quiz'}${c.members ? `, ${c.members} assigned` : ''}${c.started ? `, ${c.started} started, ${c.completed ?? 0} completed` : ''}`;
  return (
    <li className="card bld-card" style={{ ['--i' as string]: i }}>
      <a className="bld-cover" href={open} aria-label={`Edit ${title}`}>
        {c.cover ? <img src={c.cover} alt="" loading="lazy" decoding="async" /> : <span className={`bld-cover-plain t${coverTone(c.id)}`} aria-hidden="true">{title.trim().charAt(0).toUpperCase()}</span>}
        <span className="bld-cover-badges">
          <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge>
          {c.access === 'assigned' && <Badge tone="info">Assigned only</Badge>}
        </span>
      </a>
      <div className="bld-card-body">
        <a className="bld-card-title" href={open}>{title}</a>
        {c.author && <span className="bld-card-author">{c.author}</span>}
        {c.summary && <p className="bld-card-sum">{c.summary}</p>}
        <span className="bld-card-facts muted small">{facts}{`. Updated ${when(c.updatedAt)}.`}</span>
      </div>
      <div className="row bld-card-acts">
        <LinkButton size="sm" href={href('courses', c.slug)}>View</LinkButton>
        <LinkButton size="sm" variant="primary" href={href('build', c.slug)}><Icon name="pencil" size={15} />Edit</LinkButton>
      </div>
    </li>
  );
}

/** A steady colour for a course with no cover, picked from its id. */
const coverTone = (id: string) => [...id].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7) % 6;

/* ---------------- The editor ---------------- */
// certTemplateId and badgeTemplateId (null = the default) are not part of toInput: save() sends one only when the admin changed it, so a stale value never overwrites an assignment made elsewhere.
interface Draft { title: string; summary: string; lessons: CourseLesson[]; quiz: CourseQuestion[]; passMark: number; final: FinalAssessment | null; certTemplateId: TemplateId | null; badgeTemplateId: TemplateId | null }
const EMPTY: Draft = { title: '', summary: '', lessons: [], quiz: [], passMark: 70, final: null, certTemplateId: null, badgeTemplateId: null };
const toDraft = (c: Course): Draft => ({ title: c.title, summary: c.summary, lessons: c.body?.lessons ?? [], quiz: c.body?.quiz ?? [], passMark: c.body?.passMark ?? 70, final: c.body?.final ?? null, certTemplateId: c.certTemplateId ?? null, badgeTemplateId: c.badgeTemplateId ?? null });
const toInput = (d: Draft) => ({ title: d.title, summary: d.summary, body: { lessons: d.lessons, quiz: d.quiz, passMark: d.passMark, final: d.final } });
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
  // Steps whose section is unfolded. A section counts as unfolded when any of its steps is in here, so renaming
  // or reordering never loses the state. Sections start folded: a long course is then a short list.
  const [unfolded, setUnfolded] = useState<Set<string>>(() => new Set());
  const media = useApi('/api/admin/media/status', (j) => ({ enabled: !!j.enabled, missing: (j.missing ?? []) as string[] }));
  const [filesTick, setFilesTick] = useState(0);
  // Everything that can be reused, and which courses use each shared module (to warn before a shared edit).
  const mods = useApi(`/api/admin/modules?t=${filesTick}`, (j) => (j.modules ?? []) as ReusableModule[]);
  const [picking, setPicking] = useState(false);
  const [pickMsg, setPickMsg] = useState('');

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
  // Ctrl+S (Cmd+S on a Mac) saves, instead of the browser saving the page. Set below, once onSave exists.
  const saveKey = useRef<() => void>(() => undefined);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') { e.preventDefault(); saveKey.current(); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const say = (tone: 'err' | 'ok', text: string) => { setMsg({ tone, text }); if (tone === 'err') requestAnimationFrame(() => errRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })); };

  if (slug && res.state === 'loading') return <div className="stack page-gap"><PageHead kicker="Manage" title="Course builder" /><Skeleton className="adm-skel" lines={6} /></div>;
  if (slug && res.state === 'error') return <div className="card stack"><b>{res.error === 'not-found' ? 'This course does not exist.' : res.error}</b><div><LinkButton href={href('build')} size="sm">All courses</LinkButton></div></div>;

  const status: CourseStatus = course?.status ?? 'draft';
  const set = (patch: Partial<Draft>) => { setD((x) => ({ ...x, ...patch })); setMsg(null); };

  // Saves the content. Returns the saved course, or null when it failed (the message is shown).
  const save = async (): Promise<Course | null> => {
    if (!check.ok) { say('err', check.error); return null; }
    const was = JSON.parse(saved) as Draft;
    const tpl = { ...(d.certTemplateId !== was.certTemplateId ? { certTemplateId: d.certTemplateId } : {}), ...(d.badgeTemplateId !== was.badgeTemplateId ? { badgeTemplateId: d.badgeTemplateId } : {}) };
    const r = course ? await send('PUT', `/api/admin/courses/${course.id}`, { ...toInput(d), ...tpl }) : await send('POST', '/api/admin/courses', toInput(d));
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
  saveKey.current = () => { if (!busy && (dirty || !course)) void onSave(); };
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

  const restore = () => { if (backup) { setD({ ...backup, certTemplateId: backup.certTemplateId ?? course?.certTemplateId ?? null, badgeTemplateId: backup.badgeTemplateId ?? course?.badgeTemplateId ?? null }); setBackup(null); } };
  const discard = () => { setBackup(null); try { localStorage.removeItem(backupKey(slug)); } catch { /* ignore */ } };

  // Lessons and questions: add, edit, move and remove.
  const editLesson = (id: string, patch: Partial<CourseLesson>) => set({ lessons: d.lessons.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const editQ = (id: string, patch: Partial<CourseQuestion>) => set({ quiz: d.quiz.map((q) => (q.id === id ? { ...q, ...patch } : q)) });
  const move = <T,>(list: T[], i: number, by: number): T[] => { const j = i + by; if (j < 0 || j >= list.length) return list; const n = [...list]; [n[i], n[j]] = [n[j]!, n[i]!]; return n; };
  // Adds a step at a position (0 = first). It joins the section of the step next to it and opens for writing.
  const addAt = (at: number, kind: LessonKind = 'lesson', named?: string) => {
    const near: Pick<CourseLesson, 'section' | 'moduleId' | 'partial'> | undefined = named ? { section: named } : d.lessons[at - 1] ?? d.lessons[at];
    const base: CourseLesson = kind === 'quiz' ? { id: newId(), title: 'Quiz', body: '', kind, questions: [{ id: newId(), q: '', options: ['', ''], answer: -1 }], passMark: 70 }
      : kind === 'assignment' ? { id: newId(), title: 'Assignment', body: '', kind } : { id: newId(), title: '', body: '' };
    const l = near?.section ? { ...base, section: near.section, ...(near.moduleId ? { moduleId: near.moduleId, ...(near.partial ? { partial: true as const } : {}) } : {}) } : base;
    const list = [...d.lessons]; list.splice(at, 0, l);
    set({ lessons: list }); setOpen(l.id);
    setUnfolded((x) => new Set(x).add(l.id));
  };
  const addLesson = (kind: LessonKind = 'lesson') => addAt(d.lessons.length, kind);
  const renameSection = (ids: string[], section: string) => set({ lessons: d.lessons.map((l) => (ids.includes(l.id) ? { ...l, section } : l)) });
  // Sections are blocks of steps next to each other. They move and delete as a block; a step moves to another section
  // by joining the end of it. A section has no existence apart from its steps, so deleting the last step removes it.
  const moveSection = (gi: number, by: number) => {
    const j = gi + by; if (j < 0 || j >= groups.length) return;
    const gs = [...groups]; [gs[gi], gs[j]] = [gs[j]!, gs[gi]!];
    set({ lessons: gs.flatMap((g) => g.items.map(({ l }) => l)) });
  };
  const removeSection = async (g: StepGroup) => {
    const live = status === 'published' && g.items.some(({ l }) => course?.body?.lessons.some((x) => x.id === l.id));
    const n = g.items.length;
    const others = usedElsewhere(g.moduleId);
    const shared = g.moduleId ? (others.length ? ` It is a shared module, so it is only taken out of this course; ${others.map((c) => c.title).join(', ')} keep${others.length === 1 ? 's' : ''} it.` : ' It is a shared module that no other course uses, so it is deleted.') : '';
    if (!(await ask({ title: `Delete the section "${g.section || 'without a name'}" and its ${n} step${n === 1 ? '' : 's'}?`, body: `${shared}${live ? ' Learners who finished them will no longer have them counted.' : ''}`.trim() || undefined, confirmLabel: 'Delete', tone: 'danger' }))) return;
    const gone = new Set(g.items.map(({ l }) => l.id));
    set({ lessons: d.lessons.filter((l) => !gone.has(l.id)) });
  };
  // A step joins another section by moving to the end of it (and, if that section is a shared module, into the module).
  const moveToGroup = (id: string, gi: number) => {
    const g = groups[gi]; const l = d.lessons.find((x) => x.id === id); if (!g || !l) return;
    const lastId = g.items[g.items.length - 1]!.l.id;
    const rest = d.lessons.filter((x) => x.id !== id);
    const at = rest.findIndex((x) => x.id === lastId) + 1;
    const { moduleId: _m, partial: _p, ...plain } = l;
    rest.splice(at, 0, { ...plain, section: g.section, ...(g.moduleId ? { moduleId: g.moduleId, ...(g.items[0]!.l.partial ? { partial: true as const } : {}) } : {}) });
    set({ lessons: rest });
  };
  // Stops sharing a module in this course: the steps stay here as this course's own, the module stays for the others.
  const unlinkModule = (g: StepGroup) => {
    const ids = new Set(g.items.map(({ l }) => l.id));
    set({ lessons: d.lessons.map((l) => { if (!ids.has(l.id)) return l; const { moduleId: _m, partial: _p, ...rest } = l; return rest; }) });
  };
  const usedElsewhere = (moduleId: string | null | undefined) => (moduleId ? (mods.state === 'ok' ? mods.data.find((m) => m.moduleId === moduleId)?.courses.filter((c) => c.id !== course?.id) ?? [] : []) : []);
  // Puts a module from the library at the end of this course. Its steps are the same ones other courses use.
  const addModule = (m: TakenModule) => {
    if (d.lessons.some((l) => l.moduleId === m.id)) { setPickMsg('This course already has that module.'); return; }
    if (d.lessons.length + m.lessons.length > LIMITS.lessons) { setPickMsg(`That would make more than ${LIMITS.lessons} steps.`); return; }
    set({ lessons: [...d.lessons, ...m.lessons] });
    setUnfolded((x) => new Set(x).add(m.lessons[0]!.id));
    setPickMsg(`Added "${m.title}" with ${m.lessons.length} step${m.lessons.length === 1 ? '' : 's'}. Save the course to keep it.`);
    mods.reload();
  };
  const addQ = () => set({ quiz: [...d.quiz, blankQ()] });
  const addQAt = (at: number) => { const list = [...d.quiz]; list.splice(at, 0, blankQ()); set({ quiz: list }); };
  const removeLesson = async (l: CourseLesson) => {
    const live = status === 'published' && course?.body?.lessons.some((x) => x.id === l.id);
    const others = usedElsewhere(l.moduleId);
    const name = l.title || 'this lesson';
    if (l.moduleId && (l.partial || others.length)) {
      const where = others.map((c) => c.title).join(', ') || 'the other courses';
      const plural = others.length === 1 ? 's' : '';
      const ok = l.partial
        ? await ask({ title: `Take "${name}" out of this course?`, body: `It stays in the shared module, so ${where} keep${plural} it.`, confirmLabel: 'Take out', tone: 'danger' })
        : await ask({ title: `Delete "${name}" from a shared module?`, body: `It is part of a shared module that ${where} also use${plural}. Deleting it removes it from the module, so from all of them. To remove it only here, use "Make this course's own copy" on the section first.`, confirmLabel: 'Delete', tone: 'danger' });
      if (!ok) return;
      set({ lessons: d.lessons.filter((x) => x.id !== l.id) });
      return;
    }
    if (!(await ask({ title: `Delete "${name}"?`, body: live ? 'Learners who finished it will no longer have it counted.' : undefined, confirmLabel: 'Delete', tone: 'danger' }))) return;
    set({ lessons: d.lessons.filter((x) => x.id !== l.id) });
  };
  const removeQ = async (q: CourseQuestion, i: number) => { if (await ask({ title: `Delete question ${i + 1}?`, confirmLabel: 'Delete', tone: 'danger' })) set({ quiz: d.quiz.filter((x) => x.id !== q.id) }); };

  const noAnswer = d.quiz.filter((q) => rightOf(q).length === 0).length;
  const kinds = { quiz: d.lessons.filter((l) => kindOf(l) === 'quiz').length, assignment: d.lessons.filter((l) => kindOf(l) === 'assignment').length };
  const kindsText = [kinds.quiz && `${kinds.quiz} quiz${kinds.quiz === 1 ? '' : 'zes'}`, kinds.assignment && `${kinds.assignment} assignment${kinds.assignment === 1 ? '' : 's'}`].filter(Boolean).join(', ');
  // Steps in a row with the same section make one group, the same way learners see them.
  const groups: StepGroup[] = [];
  d.lessons.forEach((l, i) => {
    const section = l.section ?? '', moduleId = l.moduleId ?? null, last = groups[groups.length - 1];
    if (last && last.section === section && last.moduleId === moduleId) last.items.push({ l, i }); else groups.push({ section, moduleId, items: [{ l, i }] });
  });
  const grouped = groups.some((g) => g.section);
  const sectionOptions = groups.map((g, gi) => ({ value: String(gi), label: `${g.section || 'No section'}${g.moduleId ? ' (shared)' : ''}` }));
  // Steps with no section name and no shared module are never folded: folding them would hide steps the author just had in view.
  const alwaysOpen = (g: StepGroup) => !g.section && !g.moduleId;
  const isUnfolded = (g: StepGroup) => !grouped || alwaysOpen(g) || g.items.some(({ l }) => unfolded.has(l.id) || open === l.id);
  const fold = (g: StepGroup) => {
    if (isUnfolded(g)) {
      setUnfolded((x) => { const n = new Set(x); g.items.forEach(({ l }) => n.delete(l.id)); return n; });
      if (g.items.some(({ l }) => l.id === open)) setOpen(null);
    } else setUnfolded((x) => new Set(x).add(g.items[0]!.l.id));
  };
  const full = d.lessons.length >= LIMITS.lessons;
  const stepRows = (g: StepGroup) => (
    <>
      {g.items.map(({ l, i }, pos) => (
        <Fragment key={l.id}>
          <InsertGap disabled={full} onAdd={(k) => addAt(i, k)} />
          <LessonEditor l={l} i={i} n={d.lessons.length} first={pos === 0} last={pos === g.items.length - 1} open={open === l.id} onOpen={() => setOpen(open === l.id ? null : l.id)}
            courseId={course?.id ?? null} storage={media.state === 'ok' ? media.data.enabled : null} onUploaded={() => setFilesTick((t) => t + 1)}
            sections={grouped ? sectionOptions : null} sectionValue={String(groups.indexOf(g))} onMoveToSection={(v) => moveToGroup(l.id, Number(v))}
            onChange={(patch) => editLesson(l.id, patch)} onMove={(by) => set({ lessons: move(d.lessons, i, by) })} onRemove={() => removeLesson(l)} />
        </Fragment>
      ))}
      <InsertGap disabled={full} always={grouped} onAdd={(k) => addAt(g.items[g.items.length - 1]!.i + 1, k)} />
    </>
  );
  return (
    <div className="stack bld-edit">
      <PageHead kicker={course ? STATUS_LABEL[status] : 'New course'} title={d.title.trim() || 'Untitled course'} trail={[{ label: 'Course builder', href: href('build') }]} />

      <div className="bld-bar" role="toolbar" aria-label="Course actions">
        <LinkButton size="sm" href={href('build')}><Icon name="x" size={14} />Exit</LinkButton>
        <span className="bld-state">
          {course ? <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge> : <Badge>Not saved yet</Badge>}
          <span className={`muted small${dirty ? ' bld-dirty' : ''}`} aria-live="polite">{dirty ? 'Unsaved changes' : course ? `Saved ${when(course.updatedAt)}` : ''}</span>
        </span>
        <span className="grow" />
        {course && <LinkButton size="sm" href={href('courses', course.slug)}>{status === 'draft' ? 'Preview' : 'View'}</LinkButton>}
        {status !== 'archived' && course && status === 'published' && <Button size="sm" disabled={busy} onClick={() => void setStatus('draft')()}>Unpublish</Button>}
        {course && status !== 'archived' && <Button size="sm" disabled={busy} onClick={() => void setStatus('archived')()}>Archive</Button>}
        {status === 'archived' && <Button size="sm" disabled={busy} onClick={() => void setStatus('draft')()}>Restore as draft</Button>}
        <Button size="sm" variant={status === 'published' ? 'primary' : undefined} disabled={busy || (!dirty && !!course)} title="Ctrl+S" onClick={() => void onSave()}>{busy ? 'Saving...' : status === 'published' ? 'Save changes' : 'Save draft'}</Button>
        {status === 'draft' && <Button size="sm" variant="primary" disabled={busy || d.lessons.length === 0} title={d.lessons.length === 0 ? 'Add at least one lesson first' : undefined} onClick={() => void setStatus('published')()}>Publish</Button>}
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
        <div className={`bld-detailgrid${!course || media.state === 'ok' ? ' with-cover' : ''}`}>
          {course && media.state === 'ok'
            ? <CoverPicker course={course} enabled={media.data.enabled} onChange={(cover) => { setCourse({ ...course, cover }); setFilesTick((t) => t + 1); }} />
            : !course && <div className="bld-cover-slot"><span className="muted small">Save the draft first. Then you can add a cover picture for the course card.</span></div>}
          <div className="stack">
            <label className="bld-field"><span>Title <Count n={d.title.trim().length} max={LIMITS.title} /></span>
              <input type="text" value={d.title} maxLength={LIMITS.title} onChange={(e) => set({ title: e.target.value })} placeholder="For example: Security basics" />
            </label>
            <label className="bld-field"><span>Summary <Count n={d.summary.trim().length} max={LIMITS.summary} /></span>
              <textarea value={d.summary} maxLength={LIMITS.summary} rows={3} onChange={(e) => set({ summary: e.target.value })} placeholder="One or two sentences shown on the course card" />
            </label>
            {course && <p className="muted small">Link: <a href={href('courses', course.slug)}>#/courses/{course.slug}</a>. It stays the same when you rename the course.</p>}
            {course && <TemplatePicks cert={d.certTemplateId} badge={d.badgeTemplateId} onChange={(patch) => set(patch)} />}
          </div>
        </div>
      </section>

      <section className="card stack bld-sec" aria-labelledby="bld-lessons">
        <div className="row"><h2 id="bld-lessons" className="grow">Lessons <span className="count">{d.lessons.length}</span></h2>{kindsText && <span className="muted small">{kindsText} among them</span>}</div>
        {d.lessons.length === 0 ? <p className="muted">No lessons yet. A course needs at least one lesson before it can be published.</p>
          : <p className="muted small">Put a quiz after the lessons it checks, and an assignment where learners should hand in work. Learners go through the steps in this order.</p>}
        {groups.length > 1 && (
          <div className="row">
            <Button size="sm" variant="ghost" onClick={() => setUnfolded(new Set(d.lessons.map((l) => l.id)))}>Expand all</Button>
            <Button size="sm" variant="ghost" onClick={() => { setUnfolded(new Set()); setOpen(null); }}>Collapse all</Button>
            <span className="muted small">{groups.length} sections</span>
          </div>
        )}
        {!grouped
          ? <ol className="bld-items steps">{stepRows(groups[0] ?? { section: '', moduleId: null, items: [] })}</ol>
          : (
            <ol className="bld-groups">
              {groups.map((g, gi) => {
                const on = isUnfolded(g);
                const quizzes = g.items.filter(({ l }) => kindOf(l) === 'quiz').length, tasks = g.items.filter(({ l }) => kindOf(l) === 'assignment').length;
                const ids = g.items.map(({ l }) => l.id);
                const others = usedElsewhere(g.moduleId);
                return (
                  <li key={g.items[0]!.l.id} className={`bld-group${on ? ' on' : ''}${g.moduleId ? ' shared' : ''}`}>
                    <div className="bld-grouphead">
                      <button type="button" className="iconbtn plain bld-fold" onClick={() => fold(g)} disabled={alwaysOpen(g)} aria-expanded={on} aria-label={`${on ? 'Collapse' : 'Expand'} section ${g.section || 'without a name'}`} title={on ? 'Collapse' : 'Expand'}><Icon name="chevronDown" size={18} /></button>
                      <input type="text" value={g.section} maxLength={LIMITS.section} onChange={(e) => { if (alwaysOpen(g)) setUnfolded((x) => new Set(x).add(ids[0]!)); renameSection(ids, e.target.value); }} placeholder="Steps without a section" aria-label="Section name" />
                      <button type="button" className="bld-groupsum muted small" onClick={() => fold(g)} disabled={alwaysOpen(g)} tabIndex={-1}>
                        {g.items.length} step{g.items.length === 1 ? '' : 's'}
                        {quizzes > 0 && `, ${quizzes} quiz${quizzes === 1 ? '' : 'zes'}`}
                        {tasks > 0 && `, ${tasks} assignment${tasks === 1 ? '' : 's'}`}
                      </button>
                      <MoveButtons i={gi} n={groups.length} what="section" onMove={(by) => moveSection(gi, by)} onRemove={() => removeSection(g)} />
                    </div>
                    {g.moduleId && (
                      <p className="bld-sharednote small">
                        <Badge tone="info">Shared module</Badge>
                        <span className="muted">{g.items[0]!.l.partial ? <>This course uses {g.items.length} of {mods.state === 'ok' ? mods.data.find((m) => m.moduleId === g.moduleId)?.lessons.length ?? '?' : '?'} lessons of it. </> : null}{others.length ? <>Also used in {others.map((c) => c.title).join(', ')}. Changes here change it there too.</> : 'Not used by any other course yet.'}</span>
                        <button type="button" className="admlink" onClick={() => unlinkModule(g)} title="Keep these steps in this course only. The shared module stays for the other courses.">Make this course's own copy</button>
                      </p>
                    )}
                    {on && <ol className="bld-items steps">{stepRows(g)}</ol>}
                  </li>
                );
              })}
            </ol>
          )}
        <div className="row">
          <Button size="sm" disabled={d.lessons.length >= LIMITS.lessons} onClick={() => addLesson()}><Icon name="plus" size={15} />Add lesson</Button>
          <Button size="sm" variant="ghost" disabled={d.lessons.length >= LIMITS.lessons} onClick={() => addLesson('quiz')}><Icon name="help" size={15} />Add quiz</Button>
          <Button size="sm" variant="ghost" disabled={d.lessons.length >= LIMITS.lessons} onClick={() => addLesson('assignment')}><Icon name="pencil" size={15} />Add assignment</Button>
          <Button size="sm" variant="ghost" disabled={d.lessons.length >= LIMITS.lessons} onClick={() => addAt(d.lessons.length, 'lesson', `Section ${groups.filter((g) => g.section).length + 1}`)}><Icon name="layers" size={15} />Add section</Button>
          <Button size="sm" variant={picking ? undefined : 'ghost'} aria-expanded={picking} onClick={() => { setPicking(!picking); setPickMsg(''); }}><Icon name="route" size={15} />Reuse a module</Button>
        </div>
        {picking && <ModulePicker items={mods.state === 'ok' ? mods.data : null} error={mods.state === 'error' ? mods.error : ''} inCourse={new Set(d.lessons.flatMap((l) => (l.moduleId ? [l.moduleId] : [])))} thisCourse={course?.id ?? null} message={pickMsg} onTake={addModule} onClose={() => setPicking(false)} />}
      </section>

      {course
        ? <CourseMembers courseId={course.id} title={course.title} status={status} access={accessOf(course)} onAccess={(a) => setCourse({ ...course, access: a })} />
        : <section className="card stack bld-sec"><h2>Who can take it</h2><p className="muted small">Save the draft first. Then you can keep the course to the people you assign it to, and assign it.</p></section>}

      {course && <CourseLearners courseId={course.id} />}
      {course && <ReviewerPicker course={course} onChange={(reviewerId, reviewerName) => setCourse({ ...course, reviewerId, reviewerName })} />}
      {!course && <section className="card stack bld-sec"><h2>Reviewer</h2><p className="muted small">Save the draft first. Then you can pick who reviews hand-ins and approves the final assessment.</p></section>}

      {course && (kinds.assignment > 0 || d.final || course.body?.final) && <HandIns courseId={course.id} />}

      {course && media.state === 'ok' && <CourseFiles courseId={course.id} enabled={media.data.enabled} missing={media.data.missing} tick={filesTick} />}

      <Fold id="bld-quiz" title="Final quiz" count={d.quiz.length} summary={d.quiz.length ? `Pass with ${d.passMark}%${noAnswer ? `, ${noAnswer} without a right answer` : ''}` : 'No questions'}
        right={
          <label className="row bld-pass">Pass mark
            <input className="input" type="number" min={0} max={100} step={5} value={d.passMark} onChange={(e) => set({ passMark: e.target.value === '' ? 0 : Number(e.target.value) })} aria-label="Pass mark in percent" />%
          </label>
        }>
        <p className="muted small">{d.quiz.length === 0 ? 'Optional. Without questions the course is done when every lesson is read.' : `Learners pass with ${d.passMark}% or more. Answers are marked on the server and never sent to learners.`}{noAnswer > 0 && <> <span className="warnText">{noAnswer} question{noAnswer === 1 ? '' : 's'} still need{noAnswer === 1 ? 's' : ''} a right answer.</span></>}</p>
        <ol className="bld-items steps">
          {d.quiz.map((q, i) => (
            <Fragment key={q.id}>
              <InsertGap disabled={d.quiz.length >= LIMITS.questions} onAddHere={() => addQAt(i)} />
              <QuestionEditor q={q} i={i} n={d.quiz.length} onChange={(patch) => editQ(q.id, patch)} onMove={(by) => set({ quiz: move(d.quiz, i, by) })} onRemove={() => removeQ(q, i)} />
            </Fragment>
          ))}
          <InsertGap disabled={d.quiz.length >= LIMITS.questions} onAddHere={() => addQAt(d.quiz.length)} />
        </ol>
        <div><Button size="sm" disabled={d.quiz.length >= LIMITS.questions} onClick={addQ}><Icon name="plus" size={15} />Add question</Button></div>
      </Fold>

      <FinalEditor value={d.final} onChange={(final) => set({ final })} reviewerSet={!!course?.reviewerId}
        courseId={course?.id ?? null} storage={media.state === 'ok' ? media.data.enabled : null} onUploaded={() => setFilesTick((t) => t + 1)} />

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

type StepGroup = { section: string; moduleId: string | null; items: { l: CourseLesson; i: number }[] };
/** One thing in the reuse list: a shared module (moduleId), or a section of a course that is not shared yet (courseId and firstId). */
interface ReusableModule { key: string; moduleId: string | null; courseId: string | null; firstId: string; title: string; steps: number; quizzes: number; assignments: number; lessons: { id: string; title: string; kind: LessonKind }[]; courses: { id: string; title: string; slug: string }[] }
interface TakenModule { id: string; title: string; lessons: CourseLesson[] }

const ADD_CHOICES: { kind: LessonKind; label: string; hint: string; icon: IconName }[] = [
  { kind: 'lesson', label: 'Lesson', hint: 'Text, pictures, video or files', icon: 'book' },
  { kind: 'quiz', label: 'Quiz', hint: 'Questions that are marked for you', icon: 'help' },
  { kind: 'assignment', label: 'Assignment', hint: 'Learners hand in work to be reviewed', icon: 'pencil' },
];

/**
 * The thin gap between two items. A plus shows on hover or focus. Between steps it opens a small menu (lesson, quiz or
 * assignment); between quiz questions there is only one thing to add, so it adds a question at once (onAddHere).
 */
function InsertGap({ onAdd, onAddHere, disabled, always }: { onAdd?: (kind: LessonKind) => void; onAddHere?: () => void; disabled: boolean; always?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector<HTMLButtonElement>('.bld-gap-btn')?.focus(); } };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (disabled) return null;
  return (
    <li ref={ref} className={`bld-gap${open ? ' open' : ''}${always ? ' always' : ''}`}>
      {onAddHere
        ? <button type="button" className="bld-gap-btn" onClick={onAddHere} aria-label="Add a question here" title="Add a question here"><span><Icon name="plus" size={14} /></span></button>
        : <button type="button" className="bld-gap-btn" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu" aria-label="Add a step here" title="Add a step here"><span><Icon name="plus" size={14} /></span></button>}
      {open && onAdd && (
        <div className="bld-pop" role="menu" aria-label="Add a step here">
          <p className="small muted bld-pop-t">Add here</p>
          {ADD_CHOICES.map((c, k) => (
            <button key={c.kind} type="button" role="menuitem" className="bld-pop-i" autoFocus={k === 0} onClick={() => { setOpen(false); onAdd?.(c.kind); }}>
              <Icon name={c.icon} size={16} /><span><b>{c.label}</b><small className="muted">{c.hint}</small></span>
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

/**
 * Lists every module and named section of the other courses. Adding one links it: the steps are not copied, so a change
 * made later in any course shows in all of them. A section that is not shared yet becomes a shared module when taken.
 */
function ModulePicker({ items, error, inCourse, thisCourse, message, onTake, onClose }: {
  items: ReusableModule[] | null; error: string; inCourse: Set<string>; thisCourse: string | null; message: string;
  onTake: (m: TakenModule) => void; onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [choosing, setChoosing] = useState<string | null>(null); // key of the module whose lessons are being picked
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const list = (items ?? []).filter((m) => !(m.courseId && m.courseId === thisCourse) && (!q.trim() || `${m.title} ${m.courses.map((c) => c.title).join(' ')} ${m.lessons.map((l) => l.title).join(' ')}`.toLowerCase().includes(q.trim().toLowerCase())));
  const take = async (m: ReusableModule, only?: string[]) => {
    setBusy(m.key); setErr('');
    try {
      const target = m.moduleId ? { moduleId: m.moduleId } : { courseId: m.courseId, firstId: m.firstId };
      const r = await fetch('/api/admin/modules/take', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...target, ...(only ? { only } : {}) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error || `Could not add it (${r.status})`); return; }
      onTake(j.module as TakenModule);
      setChoosing(null); setPicked(new Set());
    } catch { setErr('The server is not reachable. Try again.'); } finally { setBusy(''); }
  };
  const choose = (m: ReusableModule) => { setChoosing(choosing === m.key ? null : m.key); setPicked(new Set()); };
  const toggle = (id: string) => setPicked((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <div className="card stack bld-picker" role="region" aria-label="Reuse a module">
      <div className="row">
        <b className="grow">Reuse a module or some of its lessons</b>
        <Button size="sm" variant="ghost" onClick={onClose}>Close</Button>
      </div>
      <p className="muted small">The steps are linked, not copied: change them once and every course that uses them shows the change. Add the whole module, or choose only the lessons you need. Learners who finished a lesson in one course do not repeat it in another.</p>
      <input type="search" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by module, lesson or course name" aria-label="Search modules" />
      {items === null && !error && <p className="muted small">Loading...</p>}
      {error && <p className="small warnText" role="alert">{error}</p>}
      {items && list.length === 0 && <p className="muted small">{items.length === 0 ? 'No other course has a named section yet. Give a section a name in any course and it shows up here.' : 'Nothing matches.'}</p>}
      <ul className="bld-picklist">
        {list.map((m) => {
          const has = !!m.moduleId && inCourse.has(m.moduleId);
          const open = choosing === m.key && !has;
          return (
            <li key={m.key} className="stack">
              <div className="row">
                <div className="grow">
                  <b>{m.title}</b> {m.moduleId && <Badge tone="info">Shared</Badge>}
                  <div className="muted small">{m.steps} step{m.steps === 1 ? '' : 's'}{m.quizzes ? `, ${m.quizzes} quiz${m.quizzes === 1 ? '' : 'zes'}` : ''}{m.assignments ? `, ${m.assignments} assignment${m.assignments === 1 ? '' : 's'}` : ''}. In {m.courses.map((c) => c.title).join(', ')}</div>
                </div>
                {has ? <Badge>Already in this course</Badge> : (
                  <>
                    <Button size="sm" variant="ghost" aria-expanded={open} disabled={!!busy} onClick={() => choose(m)}>{open ? 'Hide lessons' : 'Choose lessons'}</Button>
                    <Button size="sm" variant="primary" disabled={!!busy} onClick={() => void take(m)}>{busy === m.key && !open ? 'Adding...' : 'Add all'}</Button>
                  </>
                )}
              </div>
              {open && (
                <div className="stack bld-picklessons">
                  {m.lessons.map((l) => (
                    <label key={l.id} className="row small bld-picklesson">
                      <input type="checkbox" checked={picked.has(l.id)} onChange={() => toggle(l.id)} />
                      <span className="grow">{l.title || 'Untitled'}</span>
                      {l.kind !== 'lesson' && <Badge>{l.kind === 'quiz' ? 'Quiz' : 'Assignment'}</Badge>}
                    </label>
                  ))}
                  <div className="row">
                    <Button size="sm" variant="primary" disabled={picked.size === 0 || !!busy} onClick={() => void take(m, m.lessons.filter((l) => picked.has(l.id)).map((l) => l.id))}>{busy === m.key ? 'Adding...' : `Add ${picked.size || ''} selected`.replace('  ', ' ')}</Button>
                    <Button size="sm" variant="ghost" onClick={() => setPicked(new Set(m.lessons.map((l) => l.id)))}>Select all</Button>
                    <Button size="sm" variant="ghost" disabled={picked.size === 0} onClick={() => setPicked(new Set())}>Clear</Button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {(err || message) && <p className={`small${err ? ' warnText' : ''}`} role={err ? 'alert' : 'status'}>{err || message}</p>}
    </div>
  );
}

/** first/last: where this item sits in its own section, so a step never moves across a section (use the Section select for that). */
function MoveButtons({ i, n, what, onMove, onRemove, first = i === 0, last = i === n - 1 }: { i: number; n: number; what: string; onMove: (by: number) => void; onRemove: () => void; first?: boolean; last?: boolean }) {
  return (
    <span className="bld-move">
      <button type="button" className="iconbtn" disabled={first} onClick={() => onMove(-1)} aria-label={`Move ${what} ${i + 1} up`} title="Move up"><Icon name="up" size={16} /></button>
      <button type="button" className="iconbtn" disabled={last} onClick={() => onMove(1)} aria-label={`Move ${what} ${i + 1} down`} title="Move down"><Icon name="down" size={16} /></button>
      <button type="button" className="iconbtn bld-del" onClick={onRemove} aria-label={`Delete ${what} ${i + 1}`} title="Delete"><Icon name="trash" size={16} /></button>
    </span>
  );
}

/** Adds files to a text field of the course: each one is uploaded, then a media line goes into the text at the cursor.
 *  Used by lesson text and by the final assessment's brief, so both take pictures, videos, audio and documents the same way. */
function useMediaInsert({ value, limit, noun, courseId, storage, onText, onUploaded, onStart }: {
  value: string; limit: number; noun: string; courseId: string | null; storage: boolean | null; onText: (next: string) => void; onUploaded: () => void; onStart?: () => void;
}) {
  const text = useRef<HTMLTextAreaElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const [up, setUp] = useState<{ name: string; pct: number } | null>(null);
  const [upErr, setUpErr] = useState<string | null>(null);
  const cancel = useRef<AbortController | null>(null);
  const body = useRef(value);
  body.current = value;
  // Puts a media line where the cursor is, on its own paragraph.
  const insert = (line: string) => {
    const t = text.current, cur = body.current;
    const at = t && document.activeElement === t ? t.selectionStart : t?.selectionStart ?? cur.length;
    const before = cur.slice(0, at).replace(/\s+$/, ''), after = cur.slice(at).replace(/^\s+/, '');
    const next = `${before}${before ? '\n\n' : ''}${line}${after ? '\n\n' + after : '\n'}`;
    if (next.length > limit) { setUpErr(`The ${noun} is full, so the file was uploaded but not added. Shorten the text, then add it from Files in this course.`); return; }
    body.current = next;
    onText(next);
  };
  const onFiles = async (files: FileList | null) => {
    if (!files?.length || !courseId) return;
    setUpErr(null); onStart?.();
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
  // Pasting or dropping a file (a screenshot, say) uploads it like the button does. Plain text pastes as usual,
  // and without a saved course or file storage the browser default is left alone, as the button is disabled then.
  const take = (e: React.SyntheticEvent, files: FileList | undefined) => {
    if (!files?.length || !courseId || !storage || up) return;
    e.preventDefault();
    void onFiles(files);
  };
  const drop = {
    onPaste: (e: React.ClipboardEvent) => take(e, e.clipboardData?.files),
    onDrop: (e: React.DragEvent) => take(e, e.dataTransfer?.files),
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer?.types.includes('Files') && courseId && storage) e.preventDefault(); },
  };
  return { text, pick, up, upErr, cancel, onFiles, drop };
}

/** The progress bar, the error and the "storage is not set up" note under a text field that takes files. */
function MediaStatus({ up, upErr, cancel, storage, hint }: { up: { name: string; pct: number } | null; upErr: string | null; cancel: React.MutableRefObject<AbortController | null>; storage: boolean | null; hint?: string }) {
  return (
    <>
      {up && (
        <div className="bld-up" role="status" aria-live="polite">
          <span className="grow">Uploading {up.name}</span><b>{up.pct}%</b>
          <Button size="sm" variant="ghost" onClick={() => cancel.current?.abort()}>Cancel</Button>
          <span className="bld-upbar" style={{ ['--p' as string]: `${up.pct}%` }} aria-hidden="true" />
        </div>
      )}
      {upErr && <p className="small warnText" role="alert">{upErr}</p>}
      {storage === false && <p className="muted small">Uploading pictures, videos and files needs file storage, which is not set up yet (see "Lesson media" in the README).{hint ? ` ${hint}` : ''}</p>}
    </>
  );
}

/** A closed lesson's one-line preview: the text without its markdown (no fences, table pipes, # or media lines), 140 characters. */
function plainSnippet(md: string) {
  let fence = false;
  const lines: string[] = [];
  for (const raw of md.split('\n')) {
    if (/^\s*```/.test(raw)) { fence = !fence; continue; }
    if (fence || /^\s*!\[/.test(raw) || /^\s*\|?(\s*:?-{3,}:?\s*\|)+/.test(raw)) continue;
    const l = raw.replace(/^\s*(#{1,6}|>|-|\d+\.)\s+/, '');
    // A table row: its non-empty cells, joined by a dot.
    lines.push(/^\s*\|.*\|\s*$/.test(l) ? l.trim().slice(1, -1).split(/(?<!\\)\|/).map((c) => c.trim()).filter(Boolean).join(' · ') : l);
  }
  const t = lines.join(' ').replace(/\\\|/g, '|').replace(/\*\*|`|(?<!\w)\*|\*(?!\w)/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim();
  return t.length > 140 ? `${t.slice(0, 140).trimEnd()}...` : t;
}

function LessonEditor({ l, i, n, first, last, open, onOpen, onChange, onMove, onRemove, courseId, storage, onUploaded, sections, sectionValue, onMoveToSection }: {
  l: CourseLesson; i: number; n: number; first: boolean; last: boolean; open: boolean; onOpen: () => void;
  onChange: (p: Partial<CourseLesson>) => void; onMove: (by: number) => void; onRemove: () => void;
  /** The sections of the course to move this step to (value is the position of the section); null while the course has none. */
  sections: { value: string; label: string }[] | null; sectionValue: string; onMoveToSection: (value: string) => void;
  courseId: string | null; storage: boolean | null; onUploaded: () => void;
}) {
  const [preview, setPreview] = useState(false);
  const { text, pick, up, upErr, cancel, onFiles, drop } = useMediaInsert({ value: l.body, limit: LIMITS.lessonBody, noun: 'lesson text', courseId, storage, onText: (body) => onChange({ body }), onUploaded, onStart: () => setPreview(false) });
  const k = kindOf(l);
  const videoBad = !!l.video?.trim() && !parseYouTube(l.video);
  const qs = l.questions ?? [];
  const editQ = (id: string, patch: Partial<CourseQuestion>) => onChange({ questions: qs.map((q) => (q.id === id ? { ...q, ...patch } : q)) });
  const moveQ = (j: number, by: number) => { const t = j + by; if (t < 0 || t >= qs.length) return; const list = [...qs]; [list[j], list[t]] = [list[t]!, list[j]!]; onChange({ questions: list }); };
  const addQAt = (at: number) => { const list = [...qs]; list.splice(at, 0, blankQ()); onChange({ questions: list }); };
  const qMissing = qs.filter((q) => rightOf(q).length === 0).length;
  const what = k === 'quiz' ? 'Quiz' : k === 'assignment' ? 'Assignment' : 'Lesson';
  const addTitle = !courseId ? 'Save the draft first, then add files' : storage === false ? 'File storage is not set up yet' : 'Add a picture, video, audio or document';
  return (
    <li className={`bld-item-ed${open ? ' open' : ''}`}>
      <div className="bld-ihead">
        <span className={`bld-n${k !== 'lesson' ? ` k-${k}` : ''}`} aria-hidden="true">{k === 'quiz' ? <Icon name="help" size={15} /> : k === 'assignment' ? <Icon name="pencil" size={14} /> : i + 1}</span>
        <input type="text" value={l.title} maxLength={LIMITS.lessonTitle} onChange={(e) => onChange({ title: e.target.value })} placeholder={`${what} ${i + 1} title`} aria-label={`${what} ${i + 1} title`} />
        <button type="button" className="btn sm ghost" onClick={onOpen} aria-expanded={open}>{open ? 'Close' : k === 'quiz' ? 'Edit questions' : k === 'assignment' ? 'Edit task' : l.body.trim() ? 'Edit text' : 'Write'}</button>
        <MoveButtons i={i} n={n} first={first} last={last} what={what.toLowerCase()} onMove={onMove} onRemove={onRemove} />
      </div>
      {open && sections && sections.length > 1 && (
        <div className="bld-field bld-section">
          <label htmlFor={`sec-${l.id}`}>Section</label>
          <select id={`sec-${l.id}`} className="input" value={sectionValue} onChange={(e) => onMoveToSection(e.target.value)}>
            {sections.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <small className="muted">Choosing another section moves this step to the end of it.</small>
        </div>
      )}
      {open && (
        <label className="row small bld-optional"><input type="checkbox" checked={!!l.optional} onChange={(e) => onChange({ optional: e.target.checked ? true : undefined })} /> Optional: learners can finish the course without this step</label>
      )}
      {!open && k === 'quiz' && <p className="muted small bld-snip">Quiz, {qs.length} question{qs.length === 1 ? '' : 's'}, pass with {l.passMark ?? 70}%.{qMissing > 0 && <> <span className="warnText">{qMissing} without a right answer.</span></>}</p>}
      {!open && k !== 'quiz' && (l.body.trim() || l.video) && <p className="muted small bld-snip">{l.optional ? 'Optional. ' : ''}{k === 'assignment' ? 'Assignment. ' : ''}{l.video ? 'Has a video. ' : ''}{plainSnippet(l.body)}</p>}
      {open && k === 'quiz' && (
        <div className="stack bld-body">
          <label className="stack"><span className="small"><b>Intro</b> <span className="muted">(optional) shown above the questions</span></span>
            <textarea className="bld-text" rows={3} value={l.body} maxLength={LIMITS.lessonBody} onChange={(e) => onChange({ body: e.target.value })} aria-label={`Quiz ${i + 1} intro`} placeholder="What this quiz checks" /></label>
          <div className="row"><label className="row bld-pass">Pass mark
            <input className="input" type="number" min={1} max={100} step={5} value={l.passMark ?? 70} onChange={(e) => onChange({ passMark: Math.max(1, Math.min(100, Math.round(Number(e.target.value) || 0))) })} aria-label={`Quiz ${i + 1} pass mark in percent`} />%
          </label><span className="muted small">The step counts as done once the learner passes.</span></div>
          {qMissing > 0 && <p className="small warnText">{qMissing} question{qMissing === 1 ? '' : 's'} still need{qMissing === 1 ? 's' : ''} a right answer.</p>}
          <ol className="bld-items steps">
            {qs.map((q, j) => (
              <Fragment key={q.id}>
                <InsertGap disabled={qs.length >= LIMITS.questions} onAddHere={() => addQAt(j)} />
                <QuestionEditor q={q} i={j} n={qs.length} onChange={(patch) => editQ(q.id, patch)} onMove={(by) => moveQ(j, by)}
                  onRemove={async () => { if (await ask({ title: `Delete question ${j + 1}?`, confirmLabel: 'Delete', tone: 'danger' })) onChange({ questions: qs.filter((x) => x.id !== q.id) }); }} />
              </Fragment>
            ))}
            <InsertGap disabled={qs.length >= LIMITS.questions} onAddHere={() => addQAt(qs.length)} />
          </ol>
          <div><Button size="sm" disabled={qs.length >= LIMITS.questions} onClick={() => onChange({ questions: [...qs, blankQ()] })}><Icon name="plus" size={15} />Add question</Button></div>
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
            <div className="bld-filter sm" role="group" aria-label="Lesson text view">
              <button aria-pressed={!preview} className={!preview ? 'on' : ''} onClick={() => setPreview(false)}>Write</button>
              <button aria-pressed={preview} className={preview ? 'on' : ''} onClick={() => setPreview(true)}>Preview</button>
            </div>
            <span className="grow" />
            <input ref={pick} type="file" hidden multiple accept={MEDIA_ACCEPT} onChange={(e) => void onFiles(e.target.files)} />
            <Button size="sm" disabled={!courseId || !storage || !!up} title={addTitle} onClick={() => pick.current?.click()}><Icon name="plus" size={15} />Picture, video or file</Button>
            <Count n={l.body.length} max={LIMITS.lessonBody} />
          </div>
          <MediaStatus up={up} upErr={upErr} cancel={cancel} storage={storage} hint="A YouTube video above works without it." />
          {preview
            ? <div className="bld-preview stack">{l.video && !videoBad && <YouTubePlayer url={l.video} title={l.title || `Lesson ${i + 1}`} />}{l.body.trim() ? <Rich md={l.body} /> : !l.video && <p className="muted">Nothing to preview yet.</p>}</div>
            : <textarea ref={text} className="bld-text" value={l.body} maxLength={LIMITS.lessonBody} rows={10} onChange={(e) => onChange({ body: e.target.value })} {...drop} aria-label={`${what} ${i + 1} text`}
                placeholder={k === 'assignment' ? 'Describe the task: what to do, what to hand in, and how it will be reviewed.' : 'Write the lesson. A blank line starts a new paragraph.\n\n## A heading\n- a list item\n**bold**, `code` and [a link](https://example.com)\n\n```\na block of code\n```'} />}
          <p className="muted small">Formatting: <code>## heading</code>, <code>- list</code>, <code>1. steps</code>, <code>**bold**</code>, <code>`code`</code>, <code>[text](https://...)</code>, and <code>```</code> lines around a block of code. A file you add shows as a line like <code>![caption](media:...)</code>: edit the caption between the brackets, or move the line. You can also paste or drop a picture into the text.</p>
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
  // A question you already wrote starts folded to one line; a new blank one starts open.
  const [open, setOpen] = useState(() => !q.q.trim());
  return (
    <li className={`bld-item-ed${open ? ' open' : ''}`}>
      <div className="bld-ihead">
        <span className="bld-n" aria-hidden="true">{i + 1}</span>
        <input type="text" value={q.q} maxLength={LIMITS.question} onChange={(e) => onChange({ q: e.target.value })} placeholder="The question" aria-label={`Question ${i + 1}`} autoFocus={!q.q.trim() && open} />
        <button type="button" className="btn sm ghost" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Close' : 'Edit options'}</button>
        <MoveButtons i={i} n={n} what="question" onMove={onMove} onRemove={onRemove} />
      </div>
      {!open && <p className="muted small bld-snip">{q.options.length} options{q.multi ? ', several right' : ''}.{missing && <> <span className="warnText">No right answer yet.</span></>}</p>}
      {open && <fieldset className="bld-opts">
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
      </fieldset>}
    </li>
  );
}

/** Hand-ins of this course (assignment steps and the final assessment): waiting ones first, each with its decision. */
function HandIns({ courseId }: { courseId: string }) {
  const list = useApi(`/api/admin/courses/${courseId}/submissions`, (j) => (j.submissions ?? []) as HandIn[]);
  const [show, setShow] = useState<'waiting' | 'all'>('waiting');
  const all = list.state === 'ok' ? list.data : [];
  const waiting = all.filter((x) => x.status === 'submitted');
  const rows = (show === 'waiting' ? waiting : all).slice().sort((a, b) => (a.status === 'submitted' ? 0 : 1) - (b.status === 'submitted' ? 0 : 1) || b.submittedAt - a.submittedAt);
  return (
    <Fold id="bld-handins" title="Hand-ins and reviews" count={all.length} summary={list.state === 'ok' ? `${waiting.length} waiting for review` : undefined}
      right={
        <div className="bld-filter sm" role="group" aria-label="Which hand-ins">
          <button aria-pressed={show === 'waiting'} className={show === 'waiting' ? 'on' : ''} onClick={() => setShow('waiting')}>Waiting ({waiting.length})</button>
          <button aria-pressed={show === 'all'} className={show === 'all' ? 'on' : ''} onClick={() => setShow('all')}>All</button>
        </div>
      }>
      {list.state === 'loading' && <Skeleton lines={3} />}
      {list.state === 'error' && <p className="small warnText">{list.error}</p>}
      {list.state === 'ok' && rows.length === 0 && <EmptyState title={show === 'waiting' ? 'Nothing waiting for review.' : 'No hand-ins yet. Learners hand in from an assignment step, or the final assessment, of the course.'} />}
      <ul className="handins">{rows.map((x) => <HandInRow key={`${x.userId}:${x.lessonId}`} x={x} courseId={courseId} onDone={list.reload} startOpen />)}</ul>
    </Fold>
  );
}

/** Who reviews this course. Saved at once (it is not part of the lessons), so the choice survives an unsaved draft. */
function ReviewerPicker({ course, onChange }: { course: Course; onChange: (reviewerId: string | null, name: string | null) => void }) {
  const people = useApi('/api/admin/users', (j) => ((j.users ?? []) as { id: string; name: string; email: string; role: string; disabled: boolean }[]).filter((u) => !u.disabled));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pick = async (id: string) => {
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/admin/courses/${course.id}/reviewer`, { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reviewerId: id || null }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error || `Could not save (${r.status})`); return; }
      onChange(j.course?.reviewerId ?? null, j.reviewerName ?? null);
    } catch { setErr('The server is not reachable. Try again.'); }
    finally { setBusy(false); }
  };
  const list = people.state === 'ok' ? people.data.slice().sort((a, b) => a.name.localeCompare(b.name)) : [];
  return (
    <section className="card stack bld-sec" aria-labelledby="bld-reviewer">
      <h2 id="bld-reviewer">Reviewer</h2>
      <p className="muted small">The reviewer sees every hand-in of this course under Reviews, and decides on the final assessment. Approving the final assessment is what completes the course for a learner. Admins can always review too, and nobody reviews their own work.</p>
      <div className="row">
        <SearchSelect
          className="ss-compact" value={course.reviewerId ?? ''} disabled={busy || people.state !== 'ok'} onChange={(v) => void pick(v)} aria-label="Reviewer of this course"
          options={[{ value: '', label: 'No reviewer: admins review' }, ...list.map((u) => ({ value: u.id, label: u.name, hint: u.email }))]}
        />
        {course.reviewerName && <Badge tone="ok">{course.reviewerName}</Badge>}
        {err && <span className="small warnText" role="alert">{err}</span>}
      </div>
    </section>
  );
}

/** Which certificate and badge template this course uses. The first option of each is the default, so a course with no choice always has one. */
function TemplatePicks({ cert, badge, onChange }: { cert: TemplateId | null; badge: TemplateId | null; onChange: (patch: Partial<Draft>) => void }) {
  const res = useApi('/api/admin/cert-settings', (j) => j.settings as { defaultCertificate: TemplateId; defaultBadge: TemplateId });
  const one = (shape: TemplateShape, label: string, value: TemplateId | null, key: 'certTemplateId' | 'badgeTemplateId') => {
    const def = res.state === 'ok' ? templateById(shape === 'certificate' ? res.data.defaultCertificate : res.data.defaultBadge)?.name : null;
    return (
      <label className="bld-field"><span>{label}</span>
        <select className="input" value={value ?? ''} onChange={(e) => onChange({ [key]: (e.target.value || null) as TemplateId | null })}>
          <option value="">{def ? `Default (${def})` : 'Default'}</option>
          {TEMPLATES.filter((t) => t.shape === shape).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>
    );
  };
  return (
    <div className="stack">
      <div className="ctt-picks">{one('certificate', 'Certificate template', cert, 'certTemplateId')}{one('badge', 'Badge template', badge, 'badgeTemplateId')}</div>
      <p className="muted small">The look of the certificate and badge learners get. Change the default or the designs under <a href="#/certificates?tab=templates">Certificates</a>.</p>
    </div>
  );
}

/** The final assessment: work handed in after every step, approved by the reviewer before the course counts as complete. */
function FinalEditor({ value, onChange, reviewerSet, courseId, storage, onUploaded }: {
  value: FinalAssessment | null; onChange: (f: FinalAssessment | null) => void; reviewerSet: boolean;
  courseId: string | null; storage: boolean | null; onUploaded: () => void;
}) {
  const f = value;
  const patch = (p: Partial<FinalAssessment>) => onChange({ title: f?.title ?? 'Final assessment', brief: f?.brief ?? '', criteria: f?.criteria ?? [], ...p });
  const crit = f?.criteria ?? [];
  return (
    <Fold id="bld-final" title="Final assessment" summary={f ? (f.title.trim() || 'Untitled') : 'None'}
      right={f ? <Button size="sm" variant="ghost" onClick={async () => { if (await ask({ title: 'Remove the final assessment?', body: 'Hand-ins already made are kept but no longer needed to complete the course.', confirmLabel: 'Remove', tone: 'danger' })) onChange(null); }}>Remove</Button>
        : <Button size="sm" onClick={() => onChange({ title: 'Final assessment', brief: '', criteria: [] })}><Icon name="plus" size={15} />Add a final assessment</Button>}>
      {!f && <p className="muted small">Optional. Learners hand in a piece of work after finishing every step, and the reviewer approves it. Only then is the course complete and the certificate unlocked. You can also put assignments among the lessons.</p>}
      {f && (
        <div className="stack">
          <p className="muted small">Learners see this once every step is done and the quiz (if any) is passed.{!reviewerSet && <> <span className="warnText">Pick a reviewer below before publishing.</span></>}</p>
          <label className="bld-field"><span>Title <Count n={f.title.trim().length} max={LIMITS.finalTitle} /></span>
            <input type="text" value={f.title} maxLength={LIMITS.finalTitle} onChange={(e) => patch({ title: e.target.value })} placeholder="For example: Capstone project" /></label>
          <FinalBrief brief={f.brief} title={f.title} onChange={(brief) => patch({ brief })} courseId={courseId} storage={storage} onUploaded={onUploaded} />
          <div className="stack"><span className="small"><b>What the reviewer looks for</b> <span className="muted">(optional, shown to the reviewer and the learner)</span></span>
            {crit.map((c, i) => (
              <div className="row bld-crit" key={i}>
                <input type="text" className="grow" value={c} maxLength={LIMITS.criterion} onChange={(e) => patch({ criteria: crit.map((x, j) => (j === i ? e.target.value : x)) })} aria-label={`Criterion ${i + 1}`} />
                <button type="button" className="iconbtn" onClick={() => patch({ criteria: crit.filter((_, j) => j !== i) })} aria-label={`Remove criterion ${i + 1}`}><Icon name="x" size={15} /></button>
              </div>
            ))}
            <div><Button size="sm" variant="ghost" disabled={crit.length >= LIMITS.criteria} onClick={() => patch({ criteria: [...crit, ''] })}><Icon name="plus" size={15} />Add a criterion</Button></div>
          </div>
        </div>
      )}
    </Fold>
  );
}

/** What the learner must hand in: written like a lesson, with the same Write and Preview views and the same file upload. */
function FinalBrief({ brief, title, onChange, courseId, storage, onUploaded }: {
  brief: string; title: string; onChange: (brief: string) => void; courseId: string | null; storage: boolean | null; onUploaded: () => void;
}) {
  const [preview, setPreview] = useState(false);
  const { text, pick, up, upErr, cancel, onFiles, drop } = useMediaInsert({ value: brief, limit: LIMITS.finalBrief, noun: 'brief', courseId, storage, onText: onChange, onUploaded, onStart: () => setPreview(false) });
  const addTitle = !courseId ? 'Save the draft first, then add files' : storage === false ? 'File storage is not set up yet' : 'Add a picture, video, audio or document';
  return (
    <div className="stack">
      <span className="small"><b>What to hand in</b> <Count n={brief.trim().length} max={LIMITS.finalBrief} /></span>
      <div className="row">
        <div className="bld-filter sm" role="group" aria-label="Brief view">
          <button type="button" aria-pressed={!preview} className={!preview ? 'on' : ''} onClick={() => setPreview(false)}>Write</button>
          <button type="button" aria-pressed={preview} className={preview ? 'on' : ''} onClick={() => setPreview(true)}>Preview</button>
        </div>
        <span className="grow" />
        <input ref={pick} type="file" hidden multiple accept={MEDIA_ACCEPT} onChange={(e) => void onFiles(e.target.files)} />
        <Button size="sm" disabled={!courseId || !storage || !!up} title={addTitle} onClick={() => pick.current?.click()}><Icon name="plus" size={15} />Picture, video or file</Button>
      </div>
      <MediaStatus up={up} upErr={upErr} cancel={cancel} storage={storage} />
      {preview
        ? <div className="bld-preview stack">{brief.trim() ? <Rich md={brief} /> : <p className="muted">Nothing to preview yet.</p>}</div>
        : <textarea ref={text} className="bld-text" rows={10} value={brief} maxLength={LIMITS.finalBrief} onChange={(e) => onChange(e.target.value)} {...drop} aria-label={`${title || 'Final assessment'}: what to hand in`}
            placeholder={'The task, what the work must show, and what to send (a written answer, a link to a repository or recording).\n\n## A heading\n- a list item\n> a note shown in a box'} />}
      <p className="muted small">Same formatting as a lesson: <code>## heading</code>, <code>- list</code>, <code>- [ ] checklist</code>, <code>&gt; note</code>, <code>---</code>, <code>**bold**</code>, <code>*italic*</code>, tables and <code>[text](https://...)</code>. A file you add shows as a line like <code>![caption](media:...)</code>. You can also paste or drop a picture into the text.</p>
    </div>
  );
}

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
    <Fold id="bld-files" title="Files in this course" count={list.length} summary={total > 0 ? `${sizeLabel(total)} in storage` : 'No files'} right={total > 0 ? <span className="muted small">{sizeLabel(total)} in storage</span> : undefined}>
      {!enabled ? <p className="muted small">File storage is not set up yet{missing.length ? ` (missing: ${missing.join(', ')})` : ''}. Pictures, videos and documents can be added once it is.</p>
        : list.length === 0 ? <p className="muted small">No files yet. Open a lesson and use Picture, video or file.</p>
        : (
          <ul className="bld-files">
            {list.map((m) => (
              <li key={m.id}>
                <span className="bld-fkind" aria-hidden="true">{m.kind === 'image' ? 'IMG' : m.kind === 'video' ? 'VID' : m.kind === 'audio' ? 'AUD' : 'DOC'}</span>
                <span className="bld-fname"><a href={`/api/media/${m.id}`} target="_blank" rel="noreferrer">{m.name}</a><small className="muted">{sizeLabel(m.size)}</small></span>
                {m.used ? <Badge tone="ok">In a lesson</Badge> : <Badge>Not used</Badge>}
                <Button size="sm" variant="ghost" onClick={() => void copy(m)}>{copied === m.id ? 'Copied' : 'Copy line'}</Button>
                {!m.used && <IconButton icon="trash" label={`Delete ${m.name}`} tone="danger" onClick={() => void del(m)} />}
              </li>
            ))}
          </ul>
        )}
      {err && <p className="small warnText" role="alert">{err}</p>}
      <p className="muted small">"In a lesson" counts saved lessons; save the course after adding or removing a file.</p>
    </Fold>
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
    <div className="bld-cover-edit">
        <div className="bld-cover bld-cover-prev">
          {course.cover ? <img src={`/api/media/${course.cover}`} alt="The current cover" /> : <span className={`bld-cover-plain t${coverTone(course.id)}`} aria-hidden="true">{course.title.trim().charAt(0).toUpperCase()}</span>}
          {pct !== null && <span className="bld-cover-up" role="status">Uploading {pct}%</span>}
        </div>
        <div className="stack bld-cover-side">
          <p className="muted small">Shown on the course card and as the banner on the course page. Use 1600 by 400 pixels (4 to 1, slim). It then shows whole everywhere; any other shape is cropped on cards. PNG, JPEG or WebP, up to 10 MB.</p>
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

  );
}
