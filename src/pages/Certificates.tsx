// Course certificates: the learner's certificate for a course (#/courses/<slug>/certificate), the public verify page
// (#/verify/<id>, no sign in). The admin list and templates are in CertificatesAdmin.tsx. The server issues every certificate
// from stored progress; this page only asks for it and shows it.
import { useEffect, useRef, useState } from 'react';
import type { Course } from '../../shared/courses';
import type { PublicCertificate } from '../../shared/certificates';
import { useApi } from '../lib/api';
import { href } from '../lib/router';
import { LOGO_FULL } from '../components/Sidebar';
import { CertificateArt } from '../components/certificate/CertificateArt';
import { DEFAULT_TWEAKS, type TemplateId, type TemplateTweaks } from '../../shared/certTemplates';
import { Badge, Button, CopyButton, LinkButton, PageHead, Skeleton } from '../ui';
import { Icon } from '../ui/icons';

export interface MyCertificate extends PublicCertificate { courseId: string; slug: string | null }

const longDate = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
/** The address printed on a certificate. A hash link, so it opens on any host without server set up. */
export const verifyUrl = (id: string) => `${window.location.origin}/#/verify/${id}`;

/* ---------------- A learner's certificate for one course ---------------- */
interface CertTemplate { id: TemplateId; tweaks: TemplateTweaks }
type Claim = { state: 'loading' } | { state: 'ok'; cert: MyCertificate; created: boolean; template: CertTemplate; badge: CertTemplate | null } | { state: 'error'; error: string };
type View = 'certificate' | 'badge';
const VIEWS: [View, string][] = [['certificate', 'Certificate'], ['badge', 'Badge']];

/** exit: where the back button goes; the course home by default. */
export function CourseCertificate({ c, exit }: { c: Course; exit?: { href: string; label: string } }) {
  const backTo = exit ?? { href: href('courses', c.slug), label: 'Back to the course' };
  const [res, setRes] = useState<Claim>({ state: 'loading' });
  const [view, setView] = useState<View>('certificate');
  useEffect(() => {
    let live = true;
    // Asking is safe to repeat: the server returns the certificate already issued, or issues one if the course is complete.
    fetch(`/api/courses/${encodeURIComponent(c.slug)}/certificate`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!live) return;
        if (!r.ok) setRes({ state: 'error', error: j.error || `Could not load the certificate (${r.status})` });
        else setRes({ state: 'ok', cert: j.certificate as MyCertificate, created: !!j.created, template: (j.certificate?.template as CertTemplate | undefined) ?? { id: 'classic', tweaks: DEFAULT_TWEAKS }, badge: (j.certificate?.badge as CertTemplate | undefined) ?? null });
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
  const badge = res.badge;
  const shown = badge && view === 'badge' ? 'badge' : 'certificate';
  const art = shown === 'badge' ? badge! : res.template;
  const data = { name: cert.name, course: cert.course, issuedAt: cert.issuedAt, credentialId: cert.id, verifyUrl: url, revoked: cert.status === 'revoked' };
  // A tablist: one tab stop, arrows (and Home, End) move between the two views and select.
  const onViewKey = (e: React.KeyboardEvent) => {
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? 1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (shown === 'badge' ? 0 : 1) : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (shown === 'badge' ? 0 : 1) : -1;
    if (to < 0) return;
    e.preventDefault();
    setView(VIEWS[to][0]);
    document.getElementById(`cert-view-${VIEWS[to][0]}`)?.focus();
  };
  return (
    <div className="cta-page">
      {res.created && <div className="card certnew noprint" role="status"><Icon name="award" /> <b>Well done. Your certificate is issued.</b> <span className="muted">Share the verify link so anyone can check it.</span></div>}
      {cert.status === 'revoked' && <div className="card notice noprint certwarn" role="alert">An admin revoked this certificate on {longDate(cert.revokedAt!)}. The verify link shows it as revoked. Ask an admin if you think this is a mistake.</div>}
      <div className="cta-bar noprint certtop">
        <Button variant="primary" onClick={() => window.print()} disabled={cert.status === 'revoked'}>Print or save as PDF</Button>
        <CopyButton text={url} className="btn" label="Copy verify link" />
        <span className="cta-bar-quiet">
          <LinkButton variant="ghost" href={href('verify', cert.id)}>Open verify page</LinkButton>
          <LinkButton variant="ghost" href={backTo.href}>{backTo.label}</LinkButton>
        </span>
      </div>
      {badge && (
        <div className="bld-filter cta-views noprint" role="tablist" aria-label="Show the certificate or the badge" onKeyDown={onViewKey}>
          {VIEWS.map(([k, label]) => <button key={k} type="button" role="tab" id={`cert-view-${k}`} aria-selected={shown === k} aria-controls="cert-view-panel" tabIndex={shown === k ? 0 : -1} className={shown === k ? 'on' : ''} onClick={() => setView(k)}>{label}</button>)}
        </div>
      )}
      <div className="cta-stage" id="cert-view-panel" role={badge ? 'tabpanel' : undefined} aria-labelledby={badge ? `cert-view-${shown}` : undefined}>
        <CertificateArt key={shown} templateId={art.id} tweaks={art.tweaks} data={data} label={shown === 'badge' ? `Badge for ${cert.name}, ${cert.course}` : undefined} />
      </div>
    </div>
  );
}

/* ---------------- Public verify page ---------------- */
export function VerifyPage({ id }: { id?: string }) {
  const [typed, setTyped] = useState(id ?? '');
  const res = useApi(id ? `/api/verify/${encodeURIComponent(id)}` : null, (j) => ({
    cert: j.certificate as PublicCertificate,
    template: (j.template as CertTemplate | undefined) ?? { id: 'classic' as TemplateId, tweaks: DEFAULT_TWEAKS },
  }));
  const [blank, setBlank] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const go = (e: React.FormEvent) => {
    e.preventDefault();
    if (typed.trim()) { setBlank(false); window.location.hash = href('verify', typed.trim()); } else { setBlank(true); field.current?.focus(); }
  };
  const ok = res.state === 'ok' ? res.data.cert : null;
  const valid = ok?.status === 'valid';
  return (
    <div className="vfy">
      <header className="vfy-top">
        <a href="#/" className="vfy-logo" aria-label="Concretio Academy"><img src={LOGO_FULL} alt="Concretio" height={26} /></a>
        <span className="vfy-label">Credential verification</span>
        <span className="vfy-pill">Public page, no login needed</span>
      </header>
      <main className={`vfy-main${ok ? ' two' : ''}`} id="main">
        <div className="vfy-left">
        <h1>Check a certificate</h1>
        <p className="muted">Type the credential ID printed on the certificate, for example CIO-7KQ2M9XH4P.</p>
        <form className="vfy-form" onSubmit={go}>
          <label htmlFor="vfy-id">Credential ID</label>
          <div className="vfy-row">
            <input id="vfy-id" ref={field} type="text" value={typed} aria-invalid={blank || undefined} onChange={(e) => { setTyped(e.target.value); setBlank(false); }} placeholder="CIO-..." autoCapitalize="characters" autoComplete="off" spellCheck={false} autoFocus={!id} />
            <Button variant="primary" type="submit">Check</Button>
          </div>
          {blank && <p className="small warnText" role="alert">Enter the credential ID. It starts with CIO-.</p>}
        </form>
        {id && res.state === 'loading' && <div className="vfy-res" role="status" aria-label="Checking"><Skeleton lines={3} /></div>}
        {id && res.state === 'error' && (
          <div className="vfy-res bad" role="status">
            <div className="vfy-head"><span className="vfy-ic" aria-hidden="true"><Icon name="x" size={18} /></span><b>{res.error === 'not-found' ? 'No certificate has this credential ID.' : res.error}</b></div>
            {res.error === 'not-found' && <p className="muted">Check the ID for typing mistakes. It starts with CIO- and has 10 more letters and digits.</p>}
            {res.error !== 'not-found' && <p><Button size="sm" onClick={res.reload}>Try again</Button></p>}
          </div>
        )}
        {ok && (
          <div className={`vfy-res ${valid ? 'ok' : 'bad'}`} role="status">
            <div className="vfy-head">
              <span className="vfy-ic" aria-hidden="true"><Icon name={valid ? 'check' : 'x'} size={18} /></span>
              <b>{valid ? 'Valid certificate' : 'Revoked certificate'}</b>
              <span className="certcode">{ok.id}</span>
            </div>
            <dl className="vfy-facts">
              <div><dt>Name</dt><dd>{ok.name}</dd></div>
              <div><dt>Course</dt><dd>{ok.course}</dd></div>
              <div><dt>Issued</dt><dd>{longDate(ok.issuedAt)}</dd></div>
              {ok.revokedAt && <div><dt>Revoked</dt><dd>{longDate(ok.revokedAt)}</dd></div>}
            </dl>
            <p className="muted">{valid ? 'Concretio Academy issued this certificate and it is valid.' : 'Concretio Academy revoked this certificate. It is no longer valid.'}</p>
          </div>
        )}
        </div>
        {ok && res.state === 'ok' && (
          <div className="vfy-art cta-stage">
            <CertificateArt templateId={res.data.template.id} tweaks={res.data.template.tweaks} data={{ name: ok.name, course: ok.course, issuedAt: ok.issuedAt, credentialId: ok.id, verifyUrl: verifyUrl(ok.id), revoked: !valid }} />
          </div>
        )}
      </main>
    </div>
  );
}
