// Admin Certificates (#/certificates): two tabs. Issued is every certificate with its verify link and revoke. Templates is the
// gallery of the six layouts: choose the default of each shape, customise a template, and say which courses use it.
// The server owns every rule (shared/certTemplates.ts); this page shows its messages as written.
import { useEffect, useMemo, useRef, useState } from 'react';
import { resolveTweaks, type CertSettings, type TemplateDef, type TemplateId, type TemplateShape } from '../../shared/certTemplates';
import { useApi } from '../lib/api';
import { groupByPerson } from '../lib/certGroups';
import { href } from '../lib/router';
import { oneOf, orNull, useHashQuery, useQueryText } from '../lib/hashQuery';
import { CertificateArt } from '../components/certificate/CertificateArt';
import { Badge, Button, EmptyState, PageHead, PagedList, Skeleton } from '../ui';
import { ask } from '../ui/confirm';
import { CloseButton, Modal } from '../ui/Modal';
import type { CourseCard } from './Courses';
import { Avatar } from './Dashboards';
import type { MyCertificate } from './Certificates';
import { CertTemplateEditor } from './CertTemplateEditor';
import '../styles/cert-templates.css';

interface AdminCertificate extends MyCertificate { userId: string; email: string | null; revokedBy: string | null }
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
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  if (res.state === 'loading') return <div role="status" aria-label="Loading certificates"><Skeleton lines={4} /></div>;
  if (res.state === 'error') return <div className="card notice">{res.error === 'not-found' ? 'Not found.' : res.error}</div>;
  const n = q.trim().toLowerCase();
  // A match on one certificate keeps the person's whole card.
  const people = groupByPerson(res.data);
  const list = people.filter((g) => !n || `${g.name} ${g.email ?? ''} ${g.certs.map((c) => `${c.course} ${c.id}`).join(' ')}`.toLowerCase().includes(n));
  const revoked = res.data.filter((c) => c.status === 'revoked').length;
  const flip = async (c: AdminCertificate) => {
    const revoke = c.status === 'valid';
    const ok = revoke
      ? await ask({ title: `Revoke ${c.id} of ${c.name} for ${c.course}?`, body: `The verify page will show it as revoked, and ${c.name} gets a notification.`, confirmLabel: 'Revoke', tone: 'danger' })
      : await ask({ title: `Reinstate ${c.id} of ${c.name} for ${c.course}?`, body: 'The verify page will show it as valid again.', confirmLabel: 'Reinstate', tone: 'primary' });
    if (!ok) return;
    setBusy(c.id); setErr('');
    try {
      const r = await fetch(`/api/admin/certificates/${c.id}`, { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revoked: revoke }) });
      if (!r.ok) setErr((await r.json().catch(() => ({}))).error || `Could not change it (${r.status})`);
      res.reload();
    } catch { setErr('The server is not reachable. Try again.'); }
    finally { setBusy(null); }
  };
  return (
    <>
      <div className="lf-certbar">
        <input className="input catq" type="search" placeholder="Search name, email, course or ID" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search certificates" />
        <span className="t-meta lf-num">{plural(people.length, 'person', 'people')}, {res.data.length} issued{revoked ? `, ${revoked} revoked` : ''}</span>
      </div>
      {err && <div className="card notice" role="alert">{err}</div>}
      {res.data.length === 0 && <EmptyState title="No certificates yet. A learner gets one when they finish every lesson of a course and pass its quiz." />}
      {res.data.length > 0 && list.length === 0 && <EmptyState title={`No certificate matches "${q}".`} />}
      <PagedList
        label="People with certificates"
        items={list}
        pageSize={12}
        getKey={(g) => g.userId}
        render={(g) => (
          <div className="card lf-person">
            <div className="lf-person-head">
              <Avatar name={g.name} />
              <div className="lf-person-who">
                <b className="t-card" title={g.name}>{g.name}</b>
                {g.email && <span className="t-meta" title={g.email}>{g.email}</span>}
              </div>
              <Badge tone={g.revoked ? 'warn' : 'accent'}>{plural(g.certs.length, 'certificate')}{g.revoked ? `, ${g.revoked} revoked` : ''}</Badge>
            </div>
            <ul className="lf-tiles" aria-label={`Certificates of ${g.name}`}>
              {g.certs.map((c) => (
                <li key={c.id} className={`lf-tile${c.status === 'revoked' ? ' is-revoked' : ''}`}>
                  <b className="lf-tile-course clamp-2" title={c.course}>{c.course}</b>
                  <div className="lf-tile-meta">
                    <Badge tone={c.status === 'valid' ? 'ok' : 'warn'}>{c.status === 'valid' ? 'Valid' : 'Revoked'}</Badge>
                    <span className="t-meta">Issued {longDate(c.issuedAt)}</span>
                    {c.revokedAt && <span className="t-meta">Revoked {longDate(c.revokedAt)}{c.revokedBy ? ` by ${c.revokedBy}` : ''}</span>}
                    <span className="certcode">{c.id}</span>
                  </div>
                  <div className="lf-tile-acts">
                    <a className="btn sm" href={href('verify', c.id)} target="_blank" rel="noopener noreferrer" aria-label={`Verify page of ${c.course} certificate of ${g.name}`}>Verify page</a>
                    <Button size="sm" disabled={busy === c.id} aria-label={`${c.status === 'valid' ? 'Revoke' : 'Reinstate'} ${c.course} certificate of ${g.name}`} onClick={() => void flip(c)}>{c.status === 'valid' ? 'Revoke' : 'Reinstate'}</Button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      />
    </>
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
