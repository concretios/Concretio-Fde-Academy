// Course certificates: the learner's certificate for a course (#/courses/<slug>/certificate), the public verify page
// (#/verify/<id>, no sign in) and the admin list with revoke (#/certificates). The server issues every certificate
// from stored progress; this page only asks for it and shows it.
import { useEffect, useState } from 'react';
import type { Course } from '../../shared/courses';
import type { PublicCertificate } from '../../shared/certificates';
import { useApi } from '../lib/api';
import { href } from '../lib/router';
import { useQueryText } from '../lib/hashQuery';
import { LOGO_FULL } from '../components/Sidebar';
import { Badge, Button, CopyButton, EmptyState, LinkButton, PageHead, PagedList, Skeleton } from '../ui';
import { ask } from '../ui/confirm';
import { Icon } from '../ui/icons';

export interface MyCertificate extends PublicCertificate { courseId: string; slug: string | null }
interface AdminCertificate extends MyCertificate { email: string | null; revokedBy: string | null }

const longDate = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
/** The address printed on a certificate. A hash link, so it opens on any host without server set up. */
export const verifyUrl = (id: string) => `${window.location.origin}/#/verify/${id}`;

/* ---------------- A learner's certificate for one course ---------------- */
type Claim = { state: 'loading' } | { state: 'ok'; cert: MyCertificate; created: boolean } | { state: 'error'; error: string };

/** exit: where the back button goes; the course home by default (the FDE Program passes its final assessment page). */
export function CourseCertificate({ c, exit }: { c: Course; exit?: { href: string; label: string } }) {
  const backTo = exit ?? { href: href('courses', c.slug), label: 'Back to the course' };
  const [res, setRes] = useState<Claim>({ state: 'loading' });
  useEffect(() => {
    let live = true;
    // Asking is safe to repeat: the server returns the certificate already issued, or issues one if the course is complete.
    fetch(`/api/courses/${encodeURIComponent(c.slug)}/certificate`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!live) return;
        if (!r.ok) setRes({ state: 'error', error: j.error || `Could not load the certificate (${r.status})` });
        else setRes({ state: 'ok', cert: j.certificate as MyCertificate, created: !!j.created });
      })
      .catch(() => live && setRes({ state: 'error', error: 'The server is not reachable. Check your connection and refresh.' }));
    return () => { live = false; };
  }, [c.slug]);

  if (res.state === 'loading') return <div role="status" aria-label="Getting your certificate"><Skeleton lines={3} /></div>;
  if (res.state === 'error') {
    return (
      <PageHead kicker="Certificate" title={c.title}>
        {res.error}
        <span className="row" style={{ marginTop: 12 }}><LinkButton variant="primary" href={backTo.href}>{backTo.label}</LinkButton></span>
      </PageHead>
    );
  }
  const cert = res.cert;
  const url = verifyUrl(cert.id);
  return (
    <div className="stack">
      {res.created && <div className="card certnew noprint" role="status"><Icon name="award" /> <b>Well done. Your certificate is issued.</b> <span className="muted">Share the verify link so anyone can check it.</span></div>}
      {cert.status === 'revoked' && <div className="card notice noprint certwarn" role="alert">An admin revoked this certificate on {longDate(cert.revokedAt!)}. The verify link shows it as revoked. Ask an admin if you think this is a mistake.</div>}
      <div className="row noprint certtop">
        <Button variant="primary" onClick={() => window.print()} disabled={cert.status === 'revoked'}>Print or save as PDF</Button>
        <CopyButton text={url} className="btn" label="Copy verify link" />
        <LinkButton variant="ghost" href={href('verify', cert.id)}>Open verify page</LinkButton>
        <LinkButton variant="ghost" href={backTo.href}>{backTo.label}</LinkButton>
      </div>
      <div className={`cert${cert.status === 'revoked' ? ' revoked' : ''}`} role="img" aria-label={`Certificate of completion for ${cert.name}, ${cert.course}`}>
        <div className="certin">
          <img src={LOGO_FULL} alt="Concretio" height={34} />
          <div className="certkick">Certificate of completion</div>
          <p className="certsmall">This certifies that</p>
          <div className="certname">{cert.name}</div>
          <p className="certsmall">has completed the course</p>
          <div className="certlevel">{cert.course}</div>
          <p className="certsmall">at Concretio Academy</p>
          <div className="certfoot"><span>Issued on {longDate(cert.issuedAt)}</span><span>Concretio Academy</span></div>
          <div className="certid">Credential ID <b>{cert.id}</b><br />Verify at {url.replace(/^https?:\/\//, '')}</div>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Public verify page ---------------- */
export function VerifyPage({ id }: { id?: string }) {
  const [typed, setTyped] = useState(id ?? '');
  const res = useApi(id ? `/api/verify/${encodeURIComponent(id)}` : null, (j) => j.certificate as PublicCertificate);
  const go = (e: React.FormEvent) => { e.preventDefault(); if (typed.trim()) window.location.hash = href('verify', typed.trim()); };
  return (
    <div className="verifywrap">
      <main className="verifycard" id="main">
        <a href="#/" className="verifylogo" aria-label="Concretio Academy"><img src={LOGO_FULL} alt="Concretio" height={28} /><span>Academy</span></a>
        <h1>Check a certificate</h1>
        <p className="muted">Type the credential ID printed on the certificate, for example CIO-7KQ2M9XH4P.</p>
        <form className="row verifyform" onSubmit={go}>
          <input type="text" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="CIO-..." aria-label="Credential ID" autoCapitalize="characters" spellCheck={false} />
          <Button variant="primary" type="submit">Check</Button>
        </form>
        {id && res.state === 'loading' && <p className="muted">Checking...</p>}
        {id && res.state === 'error' && (
          <div className="verifyres bad" role="status">
            <b>{res.error === 'not-found' ? 'No certificate has this credential ID.' : res.error}</b>
            {res.error === 'not-found' && <span className="muted">Check the ID for typing mistakes. It starts with CIO- and has 10 more letters and digits.</span>}
          </div>
        )}
        {id && res.state === 'ok' && (
          <div className={`verifyres ${res.data.status === 'valid' ? 'ok' : 'bad'}`} role="status">
            <div className="row"><Badge tone={res.data.status === 'valid' ? 'ok' : 'warn'}>{res.data.status === 'valid' ? 'Valid' : 'Revoked'}</Badge><span className="muted small">{res.data.id}</span></div>
            <dl className="kv">
              <dt>Name</dt><dd>{res.data.name}</dd>
              <dt>Course</dt><dd>{res.data.course}</dd>
              <dt>Issued</dt><dd>{longDate(res.data.issuedAt)}</dd>
              {res.data.revokedAt && <><dt>Revoked</dt><dd>{longDate(res.data.revokedAt)}</dd></>}
            </dl>
            <span className="muted small">{res.data.status === 'valid' ? 'This certificate was issued by Concretio Academy and is valid.' : 'Concretio Academy revoked this certificate. It is no longer valid.'}</span>
          </div>
        )}
        <div className="row spread">
          {id && res.state !== 'loading' ? <Button size="sm" onClick={() => { window.location.hash = href('verify'); }}>Check another</Button> : <span />}
          <a href="#/" className="small">Open the academy</a>
        </div>
      </main>
    </div>
  );
}

/* ---------------- Admin: every certificate, with revoke ---------------- */
export function CertificatesAdminPage() {
  const res = useApi('/api/admin/certificates', (j) => (j.certificates ?? []) as AdminCertificate[]);
  const [q, setQ] = useQueryText();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  if (res.state === 'loading') return <div role="status" aria-label="Loading certificates"><Skeleton lines={4} /></div>;
  if (res.state === 'error') return <div className="card notice">{res.error === 'not-found' ? 'Not found.' : res.error}</div>;
  const n = q.trim().toLowerCase();
  const list = res.data.filter((c) => !n || `${c.name} ${c.email ?? ''} ${c.course} ${c.id}`.toLowerCase().includes(n));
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
    <div className="stack page-gap">
      <PageHead kicker="Manage" title="Certificates">Every certificate issued for a course, with its public verify link. Revoke one if it was earned by mistake; the verify page shows the change at once.</PageHead>
      <div className="lf-certbar">
        <input className="input catq" type="search" placeholder="Search name, email, course or ID" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search certificates" />
        <span className="t-meta lf-num">{res.data.length} issued{revoked ? `, ${revoked} revoked` : ''}</span>
      </div>
      {err && <div className="card notice" role="alert">{err}</div>}
      {res.data.length === 0 && <EmptyState title="No certificates yet. A learner gets one when they finish every lesson of a course and pass its quiz." />}
      {res.data.length > 0 && list.length === 0 && <EmptyState title={`No certificate matches "${q}".`} />}
      <PagedList
        label="Certificates"
        items={list}
        pageSize={12}
        getKey={(c) => c.id}
        render={(c) => (
          <div className="card lf-cert">
            <div className="lf-cert-main">
              <div className="lf-cert-title"><b className="t-card" title={c.name}>{c.name}</b><Badge tone={c.status === 'valid' ? 'ok' : 'warn'}>{c.status === 'valid' ? 'Valid' : 'Revoked'}</Badge></div>
              <span className="t-meta">{c.course}. Issued {longDate(c.issuedAt)}{c.revokedAt ? `, revoked ${longDate(c.revokedAt)}${c.revokedBy ? ` by ${c.revokedBy}` : ''}` : ''}.</span>
              <span className="t-meta">{c.email} <span className="certcode">{c.id}</span></span>
            </div>
            <div className="lf-cert-acts">
              <a className="btn sm" href={href('verify', c.id)} target="_blank" rel="noopener noreferrer">Verify page</a>
              <Button size="sm" disabled={busy === c.id} onClick={() => void flip(c)}>{c.status === 'valid' ? 'Revoke' : 'Reinstate'}</Button>
            </div>
          </div>
        )}
      />
    </div>
  );
}
