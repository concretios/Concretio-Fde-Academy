// Admin Certificates (#/certificates): two tabs. Issued is every certificate with its verify link and revoke. Templates is the
// gallery of the six layouts: choose the default of each shape, customise a template, and say which courses use it.
// The server owns every rule (shared/certTemplates.ts); this page shows its messages as written.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { resolveTweaks, type CertSettings, type TemplateDef, type TemplateId, type TemplateShape } from '../../shared/certTemplates';
import { useApi } from '../lib/api';
import { groupByPerson, type PersonCerts } from '../lib/certGroups';
import { href } from '../lib/router';
import { oneOf, orNull, useHashQuery, useQueryText } from '../lib/hashQuery';
import { CertificateArt } from '../components/certificate/CertificateArt';
import { Badge, Button, EmptyState, PageHead, PagedList, Progress, SearchSelect, Skeleton } from '../ui';
import { Icon } from '../ui/icons';
import { verifyUrl } from './Certificates';
import { ask, askReason } from '../ui/confirm';
import { CloseButton, Modal } from '../ui/Modal';
import type { CourseCard } from './Courses';
import { Avatar } from './Dashboards';
import { PersonLink } from '../components/PersonProfile';
import { ago } from '../lib/people';
import type { MyCertificate } from './Certificates';
import { CertTemplateEditor } from './CertTemplateEditor';
import '../styles/cert-templates.css';

interface AdminCertificate extends MyCertificate { userId: string; email: string | null; revokedBy: string | null; revokeReason: string | null }
interface CourseRef { id: string; title: string }
interface Payload { settings: CertSettings; templates: TemplateDef[]; usage: Record<TemplateId, CourseRef[]> }

const longDate = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const SHAPE_LABEL = { certificate: 'Certificate', badge: 'Badge' } as const;

type Tab = 'issued' | 'templates';

export function CertificatesAdminPage() {
  const [qs, setQs] = useHashQuery();
  const tab = oneOf<Tab>(qs, 'tab', ['issued', 'templates'], 'issued');
  // Each tab keeps its own filter in the URL; leaving a tab drops the other one's.
  const setTab = (t: Tab) => setQs({ tab: orNull(t, 'issued'), q: null, kind: null });
  const tabBtn = (t: Tab, label: string) => (
    <button type="button" role="tab" id={`ctt-tab-${t}`} aria-selected={tab === t} aria-controls="ctt-panel" className={`mbrtab${tab === t ? ' on' : ''}`} onClick={() => setTab(t)}>{label}</button>
  );
  return (
    <div className="ctt-page">
      <PageHead kicker="Manage" title="Certificates">Every certificate issued for a course, with its public verify link, and the templates they are printed on. Revoke one if it was earned by mistake; choose a template for each course, or change the default.</PageHead>
      <div className="mbrtabs ctt-tabs" role="tablist" aria-label="Certificates">
        {tabBtn('issued', 'Issued')}
        {tabBtn('templates', 'Templates')}
      </div>
      <div id="ctt-panel" role="tabpanel" aria-labelledby={`ctt-tab-${tab}`} className="stack">
        {tab === 'issued' ? <IssuedTab /> : <TemplatesTab />}
      </div>
    </div>
  );
}

/* ---------------- Issued: one card per person, with revoke on each certificate ---------------- */
function IssuedTab() {
  const res = useApi('/api/admin/certificates', (j) => (j.certificates ?? []) as AdminCertificate[]);
  const [q, setQ] = useQueryText();
  const [qs, setQs] = useHashQuery();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  // Team and group names are extras: if they fail to load the other filters still work.
  const people = useApi('/api/admin/users', (j) => (j.users ?? []) as { id: string; name: string; managerId: string | null; lastActive: number }[]);
  const groups = useApi('/api/admin/groups', (j) => (j.groups ?? []) as { id: string; name: string; memberIds: string[] }[]);
  const courses = useApi('/api/courses', (j) => (j.courses ?? []) as { id: string; status: string }[]);
  const sort = oneOf<'' | 'name' | 'most'>(qs, 'sort', ['', 'name', 'most'], '');
  const fCourse = qs.get('course') ?? '', fStatus = oneOf<'' | 'valid' | 'revoked'>(qs, 'status', ['', 'valid', 'revoked'], ''), fTeam = qs.get('team') ?? '', fGroup = qs.get('group') ?? '';
  const active = [fCourse, fStatus, fTeam, fGroup].filter(Boolean).length;
  const [panel, setPanel] = useState(active > 0);
  if (res.state === 'loading') return <div role="status" aria-label="Loading certificates"><Skeleton lines={4} /></div>;
  if (res.state === 'error') return <div className="card notice">{res.error === 'not-found' ? 'Not found.' : res.error}</div>;
  const n = q.trim().toLowerCase();
  const names = people.state === 'ok' ? new Map(people.data.map((p) => [p.id, p])) : new Map<string, { id: string; name: string; managerId: string | null; lastActive: number }>();
  const members = new Set(groups.state === 'ok' ? groups.data.find((g) => g.id === fGroup)?.memberIds : []);
  const courseOpts = [...new Map(res.data.map((c) => [c.courseId, c.course])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const teamOpts = people.state === 'ok' ? [...new Set(people.data.map((p) => p.managerId).filter((m): m is string => !!m))].map((m) => [m, names.get(m)?.name ?? 'Unknown manager'] as const).sort((a, b) => a[1].localeCompare(b[1])) : [];
  const shown = res.data.filter((c) => (!fCourse || c.courseId === fCourse) && (!fStatus || c.status === fStatus));
  // A match on one certificate keeps the person's whole card (of the certificates that pass the filters).
  const published = new Set(courses.state === 'ok' ? courses.data.filter((c) => c.status === 'published').map((c) => c.id) : []);
  const grouped = groupByPerson(shown);
  if (sort === 'name') grouped.sort((a, b) => a.name.localeCompare(b.name));
  else if (sort === 'most') grouped.sort((a, b) => b.certs.length - a.certs.length || b.latest - a.latest);
  const list = grouped.filter((g) => (!fTeam || names.get(g.userId)?.managerId === fTeam) && (!fGroup || members.has(g.userId))
    && (!n || `${g.name} ${g.email ?? ''} ${g.certs.map((c) => `${c.course} ${c.id}`).join(' ')}`.toLowerCase().includes(n)));
  const issuedCount = list.reduce((s, g) => s + g.certs.length, 0), revoked = list.reduce((s, g) => s + g.revoked, 0);
  const setF = (k: string, v: string) => setQs({ [k]: v || null });
  const sel = (label: string, key: string, value: string, opts: readonly (readonly [string, string])[], all: string) => (
    <div className="cf-field"><span className="cf-label" id={`cf-f-${key}`}>{label}</span>
      <SearchSelect value={value} onChange={(v) => setF(key, v)} aria-label={label} options={[{ value: '', label: all }, ...opts.map(([v, t]) => ({ value: v, label: t }))]} />
    </div>
  );
  const chips = ([['course', 'Course', courseOpts.find(([id]) => id === fCourse)?.[1]], ['status', 'Status', fStatus && (fStatus === 'valid' ? 'Valid' : 'Revoked')],
    ['team', 'Team', fTeam && (names.get(fTeam)?.name ?? 'Unknown manager')], ['group', 'Group', groups.state === 'ok' ? groups.data.find((g) => g.id === fGroup)?.name : undefined]] as [string, string, string | undefined][])
    .filter((c): c is [string, string, string] => !!c[2]);
  const flip = async (c: AdminCertificate) => {
    const revoke = c.status === 'valid';
    const reason = revoke
      ? await askReason({ title: `Revoke this certificate?`, body: 'The verify page will show it as revoked at once.', facts: [['Certificate', c.id], ['Holder', c.name], ['Course', c.course], ['Emailed', `${c.name} and their manager`]], presets: ['Issued in error', 'Assessment integrity issue', 'Left the program', 'Requested by the holder'], confirmLabel: 'Revoke', tone: 'danger', reasonLabel: 'Reason for revoking' })
      : (await ask({ title: `Reinstate ${c.id} of ${c.name} for ${c.course}?`, body: 'The verify page will show it as valid again.', confirmLabel: 'Reinstate', tone: 'primary' })) ? '' : null;
    if (reason === null) return;
    setBusy(c.id); setErr('');
    try {
      const r = await fetch(`/api/admin/certificates/${c.id}`, { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(revoke ? { revoked: true, reason } : { revoked: false }) });
      if (!r.ok) setErr((await r.json().catch(() => ({}))).error || `Could not change it (${r.status})`);
      res.reload();
    } catch { setErr('The server is not reachable. Try again.'); }
    finally { setBusy(null); }
  };
  return (
    <>
      <div className="lf-certbar">
        <input className="input catq" type="search" placeholder="Search name, email, course or ID" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search certificates" />
        <button type="button" className={`cf-btn${panel ? ' on' : ''}`} aria-expanded={panel} aria-controls="cf-panel" onClick={() => setPanel(!panel)}>Filters{active > 0 && <span className="cf-count">{active}</span>}</button>
        <div className="cf-sort"><SearchSelect value={sort} onChange={(v) => setF('sort', v)} aria-label="Sort people" options={[{ value: '', label: 'Newest first' }, { value: 'name', label: 'Name A to Z' }, { value: 'most', label: 'Most certificates' }]} /></div>
        <p className="cf-sum" role="status">
          <span><b>{list.length}</b> {list.length === 1 ? 'person' : 'people'}</span>
          <span><b>{issuedCount}</b> {issuedCount === 1 ? 'certificate' : 'certificates'}</span>
          {revoked > 0 && <span className="cf-sum-bad"><b>{revoked}</b> revoked</span>}
        </p>
      </div>
      {panel && (
        <div className="cf-panel" id="cf-panel" role="group" aria-label="Filter certificates">
          {sel('Course', 'course', fCourse, courseOpts, 'All courses')}
          {sel('Status', 'status', fStatus, [['valid', 'Valid'], ['revoked', 'Revoked']], 'Any status')}
          {people.state === 'ok' && sel('Team', 'team', fTeam, teamOpts.map(([id, name]) => [id, `Team of ${name}`] as const), 'All teams')}
          {groups.state === 'ok' && groups.data.length > 0 && sel('Group', 'group', fGroup, groups.data.map((g) => [g.id, g.name] as const), 'All groups')}
        </div>
      )}
      {chips.length > 0 && (
        <div className="cf-chips" aria-label="Active filters">
          {chips.map(([k, label, text]) => (
            <button key={k} type="button" className="cf-chip" onClick={() => setF(k, '')} aria-label={`Remove filter ${label}: ${text}`}><span className="cf-chip-k">{label}</span>{text}<Icon name="x" size={13} /></button>
          ))}
          <button type="button" className="cf-clear" onClick={() => setQs({ course: null, status: null, team: null, group: null })}>Clear all</button>
        </div>
      )}
      {err && <div className="card notice" role="alert">{err}</div>}
      {res.data.length === 0 && <EmptyState title="No certificates yet. A learner gets one when they finish every lesson of a course and pass its quiz." />}
      {res.data.length > 0 && list.length === 0 && <EmptyState title={q || active ? 'No certificate matches the search and filters.' : 'No certificates.'} />}
      <div className="cf-people">
      <PagedList
        label="People with certificates"
        items={list}
        pageSize={20}
        getKey={(g) => g.userId}
        render={(g) => {
          const mgr = names.get(g.userId)?.managerId, team = mgr ? names.get(mgr)?.name : null;
          const done = new Set(g.certs.filter((c) => c.status === 'valid' && published.has(c.courseId)).map((c) => c.courseId)).size;
          return <PersonCard g={g} team={team ?? null} lastActive={names.get(g.userId)?.lastActive ?? null} done={done} total={published.size} busy={busy} onFlip={(c) => void flip(c)} />;
        }}
      />
      </div>
    </>
  );
}

/** One person: the insight (team, courses certified, counts) always, the certificate rows on "View details", three rows tall then a scroller. */
function PersonCard({ g, team, lastActive, done, total, busy, onFlip }: { g: PersonCerts<AdminCertificate>; team: string | null; lastActive: number | null; done: number; total: number; busy: string | null; onFlip: (c: AdminCertificate) => void }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="card cf-person">
      <div className="cf-phead">
        <Avatar name={g.name} />
        <div className="cf-pwho">
          <b className="t-card" title={g.name}><PersonLink id={g.userId}>{g.name}</PersonLink></b>
          {g.email && <span className="t-meta" title={g.email}>{g.email}</span>}
        </div>
        <Badge tone={g.revoked ? 'warn' : 'accent'}>{plural(g.certs.length, 'certificate')}{g.revoked ? `, ${g.revoked} revoked` : ''}</Badge>
      </div>
      {(team || total > 0 || lastActive !== null) && (
        <div className="cf-pmeta t-meta">
          {team && <span>Team of {team}</span>}
          {lastActive !== null && <span>Last active: {ago(lastActive)}</span>}
          {total > 0 && <span className="cf-meter"><Progress value={Math.round((100 * done) / total)} tone={done === total ? 'ok' : undefined} /><span>{done} of {plural(total, 'course')} certified</span></span>}
        </div>
      )}
      <button type="button" className="cf-more" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{open ? 'Hide details' : 'View details'}<Icon name={open ? 'up' : 'down'} size={14} /></button>
      {open && (
        <ul id={id} className="cf-rows" aria-label={`Certificates of ${g.name}`} tabIndex={0}>
          {g.certs.map((c) => (
            <li key={c.id} className={`cf-row${c.status === 'revoked' ? ' is-revoked' : ''}`}>
              <div className="cf-rmain">
                <b className="clamp-2" title={c.course}>{c.course}</b>
                <span className="t-meta">Issued {longDate(c.issuedAt)} <span className="certcode">{c.id}</span></span>
                {c.revokedAt && <span className="t-meta">Revoked {longDate(c.revokedAt)}{c.revokedBy ? ` by ${c.revokedBy}` : ''}</span>}
                {c.revokedAt && c.revokeReason && <span className="t-meta clamp-2" title={c.revokeReason}>Reason: {c.revokeReason}</span>}
              </div>
              <Badge tone={c.status === 'valid' ? 'ok' : 'warn'}>{c.status === 'valid' ? 'Valid' : 'Revoked'}</Badge>
              <RowMenu cert={c} owner={g.name} busy={busy === c.id} onFlip={() => onFlip(c)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The ... menu of one certificate row: the harmless things first, Revoke last and in the warning colour. */
function RowMenu({ cert, owner, busy, onFlip }: { cert: AdminCertificate; owner: string; busy: boolean; onFlip: () => void }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const close = () => setPos(null);
  useEffect(() => {
    if (!pos) return;
    const away = (e: MouseEvent) => { if (!pop.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { close(); btn.current?.focus(); } };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    window.addEventListener('scroll', close, true); window.addEventListener('resize', close);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
  }, [pos]);
  const toggle = () => { const r = btn.current?.getBoundingClientRect(); if (!r || pos) return close(); setPos({ top: r.bottom + 4, right: window.innerWidth - r.right }); };
  const copy = () => { navigator.clipboard?.writeText(verifyUrl(cert.id)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1200); }).catch(() => undefined); close(); };
  return (
    <div className="cf-menu">
      <button ref={btn} type="button" className="iconbtn" aria-haspopup="menu" aria-expanded={!!pos} disabled={busy} aria-label={`Actions for the ${cert.course} certificate of ${owner}`} title={copied ? 'Link copied' : 'Actions'} onClick={toggle}><Icon name="more" size={18} /></button>
      {pos && createPortal(
        // fixed and in a portal: the certificate list scrolls, and a scroller would clip a menu that sat inside it
        <div ref={pop} className="cf-pop" role="menu" aria-label={`Actions for ${cert.id}`} style={{ top: pos.top, right: pos.right }}>
          <a role="menuitem" href={href('verify', cert.id)} target="_blank" rel="noopener noreferrer" onClick={close}>Open verify page</a>
          <button type="button" role="menuitem" onClick={copy}>Copy verify link</button>
          <button type="button" role="menuitem" className={cert.status === 'valid' ? 'danger' : ''} onClick={() => { close(); onFlip(); }}>{cert.status === 'valid' ? 'Revoke certificate' : 'Reinstate certificate'}</button>
        </div>, document.body)}
    </div>
  );
}

/* ---------------- Templates: the gallery ---------------- */
async function sendJson(method: 'PUT', url: string, body: unknown): Promise<string | null> {
  try {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (r.ok) return null;
    return (await r.json().catch(() => ({}))).error || (r.status === 403 ? 'Only admins can change templates.' : `Could not save (${r.status})`);
  } catch { return 'The server is not reachable. Try again.'; }
}

function TemplatesTab() {
  const res = useApi('/api/admin/cert-settings', (j) => j as Payload);
  const [qs, setQs] = useHashQuery();
  const kind = oneOf<'all' | TemplateShape>(qs, 'kind', ['all', 'certificate', 'badge'], 'all');
  const [err, setErr] = useState('');
  const [editing, setEditing] = useState<TemplateDef | null>(null);
  const [assigning, setAssigning] = useState<TemplateDef | null>(null);
  if (res.state === 'loading') {
    return <div role="status" aria-label="Loading templates"><ul className="ctt-grid">{[0, 1, 2, 3, 4, 5].map((i) => <li key={i} className="card"><Skeleton lines={6} /></li>)}</ul></div>;
  }
  if (res.state === 'error') return <div className="card notice" role="alert">{res.error === 'not-found' ? 'Not found.' : res.error}</div>;

  const { settings, templates, usage } = res.data;
  const shown = templates.filter((t) => kind === 'all' || t.shape === kind);
  const chips: { id: 'all' | TemplateShape; label: string; n: number }[] = [
    { id: 'all', label: 'All', n: templates.length },
    { id: 'certificate', label: 'Certificates', n: templates.filter((t) => t.shape === 'certificate').length },
    { id: 'badge', label: 'Badges', n: templates.filter((t) => t.shape === 'badge').length },
  ];
  const isDefault = (t: TemplateDef) => (t.shape === 'certificate' ? settings.defaultCertificate : settings.defaultBadge) === t.id;

  /** Saves the whole settings object; null on success, else the server's message. */
  const saveSettings = async (next: CertSettings) => {
    const e = await sendJson('PUT', '/api/admin/cert-settings', next);
    if (!e) res.reload();
    return e;
  };
  const makeDefault = async (t: TemplateDef) => {
    const ok = await ask({
      title: `Make ${t.name} the default ${t.shape}?`,
      body: t.shape === 'certificate'
        ? 'Courses without a template of their own use it from now on. Certificates already issued keep the template they were issued with.'
        : 'Courses without a badge template of their own use it, including for badges already earned.',
      confirmLabel: 'Set as default', tone: 'primary',
    });
    if (!ok) return;
    setErr('');
    const e = await saveSettings(t.shape === 'certificate' ? { ...settings, defaultCertificate: t.id } : { ...settings, defaultBadge: t.id });
    if (e) setErr(e);
  };

  return (
    <>
      <div className="lc-chips" role="group" aria-label="Show">
        {chips.map((c) => (
          <button key={c.id} type="button" className="lc-chip" aria-pressed={kind === c.id} onClick={() => setQs({ kind: orNull(c.id, 'all') })}>
            {c.label}<span className="count">{c.n}</span>
          </button>
        ))}
      </div>
      {err && <div className="card notice" role="alert">{err}</div>}
      <ul className="ctt-grid" aria-label="Templates">
        {shown.map((t) => {
          const def = isDefault(t);
          const n = usage[t.id].length;
          return (
            <li key={t.id} className={`card ctt-card${def ? ' is-default' : ''}`}>
              <div className="ctt-thumb"><CertificateArt templateId={t.id} tweaks={resolveTweaks(settings, t.id)} data={null} /></div>
              <div className="ctt-body">
                <div className="ctt-title">
                  <h2 className="t-card">{t.name}</h2>
                  {def && <Badge tone="accent">Default</Badge>}
                </div>
                <span className="t-meta ctt-kind">{SHAPE_LABEL[t.shape]}, {t.orientation}</span>
                <p className="t-meta ctt-blurb">{t.blurb}</p>
                <button type="button" className="admlink ctt-used" onClick={() => setAssigning(t)}>Used by {plural(n, 'course')}</button>
                {def && <span className="t-meta">Every course without its own {t.shape} template uses it too.</span>}
              </div>
              <div className="ctt-acts">
                {!def && <Button size="sm" className="ctt-setdef" onClick={() => void makeDefault(t)}>Set as default {t.shape}</Button>}
                <Button size="sm" onClick={() => setEditing(t)} aria-label={`Customise ${t.name}`}>Customise</Button>
                <Button size="sm" onClick={() => setAssigning(t)} aria-label={`Assign ${t.name} to courses`}>Assign</Button>
              </div>
            </li>
          );
        })}
      </ul>
      {editing && <CertTemplateEditor template={editing} settings={settings} onClose={() => setEditing(null)} onSave={async (next) => { const e = await saveSettings(next); if (!e) setEditing(null); return e; }} />}
      {assigning && <AssignModal template={assigning} usage={usage} templates={templates} onClose={() => setAssigning(null)} onSaved={() => { setAssigning(null); res.reload(); }} />}
    </>
  );
}

/* ---------------- Assign: which courses use this template ---------------- */
// SearchSelect is a single choice, so this is a checkbox list with a search box.
function AssignModal({ template, usage, templates, onClose, onSaved }: { template: TemplateDef; usage: Payload['usage']; templates: TemplateDef[]; onClose: () => void; onSaved: () => void }) {
  const courses = useApi('/api/courses', (j) => (j.courses ?? []) as CourseCard[]);
  const [picked, setPicked] = useState(() => new Set(usage[template.id].map((c) => c.id)));
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const find = useRef<HTMLInputElement>(null);
  // A course that already uses another template of this shape: picking it here moves it.
  const elsewhere = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of templates) if (t.shape === template.shape && t.id !== template.id) for (const c of usage[t.id]) m.set(c.id, t.name);
    return m;
  }, [templates, template, usage]);
  useEffect(() => { setErr(''); }, [picked]);

  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = courses.state === 'ok' ? courses.data.filter((c) => terms.every((w) => c.title.toLowerCase().includes(w))) : [];
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const save = async () => {
    setBusy(true); setErr('');
    const e = await sendJson('PUT', `/api/admin/cert-templates/${template.id}/courses`, { courseIds: [...picked] });
    setBusy(false);
    if (e) setErr(e); else onSaved();
  };
  return (
    <Modal open onClose={onClose} label={`Courses using ${template.name}`} kind="dialog" className="ctt-modal ctt-assign" initialFocus={find}>
      <div className="ctt-mhead">
        <div><h2>Courses using {template.name}</h2><p className="t-meta">Tick the courses that should use the {template.name} {template.shape}. Courses with no choice use the default.</p></div>
        <CloseButton onClick={onClose} />
      </div>
      <div className="ctt-mbody">
        <input ref={find} className="input ctt-find" type="search" placeholder="Search courses" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search courses" />
        {courses.state === 'loading' && <div role="status" aria-label="Loading courses"><Skeleton lines={4} /></div>}
        {courses.state === 'error' && <div className="card notice" role="alert">{courses.error}</div>}
        {courses.state === 'ok' && courses.data.length === 0 && <EmptyState title="No courses yet. Build one in the course builder." />}
        {courses.state === 'ok' && courses.data.length > 0 && list.length === 0 && <EmptyState title={`No course matches "${q}".`} />}
        {list.length > 0 && (
          <ul className="ctt-clist" aria-label="Courses">
            {list.map((c) => (
              <li key={c.id}>
                <label className="ctt-crow">
                  <input type="checkbox" checked={picked.has(c.id)} onChange={() => toggle(c.id)} />
                  <span className="ctt-cname"><b>{c.title}</b>{elsewhere.has(c.id) && !picked.has(c.id) && <span className="t-meta">Uses {elsewhere.get(c.id)} now</span>}</span>
                  <span className="t-meta">{c.status === 'published' ? 'Published' : c.status === 'draft' ? 'Draft' : 'Archived'}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="ctt-mfoot">
        {err && <p className="ctt-err" role="alert">{err}</p>}
        <span className="t-meta ctt-grow" role="status">{plural(picked.size, 'course')} selected</span>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" loading={busy} disabled={busy || courses.state !== 'ok'} onClick={() => void save()}>Save</Button>
      </div>
    </Modal>
  );
}
