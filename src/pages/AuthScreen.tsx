import { useEffect, useId, useState } from 'react';
import { LOGO_FULL } from '../components/Sidebar';
import { requestReset, resetPassword, signIn } from '../lib/auth';
import { Button } from '../ui';
import { Icon } from '../ui/icons';
import '../styles/auth.css';

const SEEN_KEY = 'cca-has-account';
const POINTS: [string, string][] = [
  ['Onboarding for new joiners', 'Everything you need in your first week, in short lessons.'],
  ['The FDE Program', 'Learn Claude Code the way client teams use it, with hands-on practice.'],
  ['Progress that follows you', 'Quizzes, certificates and your progress, saved to your account.'],
];

const EYE = 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z';
const EYE_OFF = 'M3 3l18 18 M10.6 6.2A9.8 9.8 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3.2 3.9 M6.5 7.6A16.6 16.6 0 0 0 2 12s3.6 6 10 6c1.5 0 2.9-.3 4.1-.9 M9.9 9.9a3 3 0 0 0 4.2 4.2';

/** Password pill with the show/hide toggle inside it. The label is tied to the input with htmlFor; the toggle sits outside the label. */
function PasswordField({ label, value, onChange, autoComplete, placeholder, required, minLength, invalid }: {
  label: string; value: string; onChange: (v: string) => void; autoComplete: string; placeholder?: string; required?: boolean; minLength?: number; invalid?: boolean;
}) {
  const id = useId();
  const [show, setShow] = useState(false);
  return (
    <div className="authx-field">
      <label htmlFor={id}>{label}</label>
      <div className="authx-pw">
        <input id={id} className="authx-input" type={show ? 'text' : 'password'} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} required={required} minLength={minLength} aria-invalid={invalid} />
        <button type="button" className="authx-eye" aria-pressed={show} aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow((v) => !v)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={show ? EYE_OFF : EYE} /></svg>
        </button>
      </div>
    </div>
  );
}

/** The dark page of the book. Rings and orbs are decoration: pure CSS motion (auth.css), hidden from assistive tech. */
function LeftPage() {
  return (
    <aside className="authx-side">
      <div className="authx-deco" aria-hidden="true"><i className="authx-orb a" /><i className="authx-orb b" /><i className="authx-orb c" /></div>
      <span className="authx-brand authx-brand-band"><img src={LOGO_FULL} alt="Concretio" height={22} /></span>
      <div className="authx-kicker">Concretio Academy</div>
      <div className="authx-hero">
        <div className="authx-rings" aria-hidden="true">
          {[0, 1, 2].map((i) => <i key={i} className="authx-ring" style={{ '--i': i, '--d': `${360 + i * 180}px` } as React.CSSProperties} />)}
        </div>
        <h1>Learn what you need at Concretio, one course at a time.</h1>
      </div>
      <ul className="authx-points">
        {POINTS.map(([t, d]) => <li key={t}><b>{t}</b><span>{d}</span></li>)}
      </ul>
    </aside>
  );
}

function Brand() { return <span className="authx-brand"><img src={LOGO_FULL} alt="Concretio" height={22} /></span>; }
function Foot() { return <footer className="authx-foot">Concretio Academy</footer>; }

/** The first page for anyone who is not signed in. The whole academy sits behind it. */
export function AuthScreen() {
  // An invite email links to #/?invite=<email>: open on Create account with that email filled in.
  const [invited] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('invite')?.trim().toLowerCase() ?? '');
  const [inviteToken] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('t') ?? '');
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>(() => { if (invited) return 'signup'; try { return localStorage.getItem(SEEN_KEY) === '1' ? 'login' : 'signup'; } catch { return 'signup'; } });
  const [name, setName] = useState('');
  const [email, setEmail] = useState(invited);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  // A refused Google sign in (wrong domain, cancelled) comes back with the reason in the address.
  const [error, setError] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('error') ?? '');
  const [googleOn, setGoogleOn] = useState(false);
  const [sent, setSent] = useState('');
  useEffect(() => {
    fetch('/api/auth/config', { credentials: 'same-origin' }).then((r) => r.json()).then((c) => setGoogleOn(!!c.google)).catch(() => setGoogleOn(false));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    if (mode === 'forgot') {
      const r = await requestReset(email);
      setBusy(false);
      if (r.ok) setSent(r.text); else setError(r.text);
      return;
    }
    const err = await signIn(mode, email, password, name, email.trim().toLowerCase() === invited ? inviteToken : undefined);
    setBusy(false);
    if (err) setError(err);
    else { try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* ignore */ } }
  };

  return (
    <div className="authx">
      <div className="authx-book">
        <LeftPage />

        <main className="authx-panel" id="main">
          <div className="authx-top">
            <Brand />
            {mode !== 'forgot' && (
              mode === 'login'
                ? <button type="button" className="authx-switch" onClick={() => { setMode('signup'); setError(''); }}><Icon name="users" size={18} />Create account</button>
                : <button type="button" className="authx-switch" onClick={() => { setMode('login'); setError(''); }}><Icon name="users" size={18} />Sign in</button>
            )}
          </div>
          <div className="authx-body">
            {mode === 'forgot' ? (
              <>
                <h2 className="authx-title">Reset your password</h2>
                <p className="authx-lead">Type the email you sign in with. We will send you a link to set a new password. It also unlocks a locked account.</p>
                {sent ? (
                  <div className="authx-msg ok" role="status">{sent}</div>
                ) : (
                  <form onSubmit={submit} className="authx-form" aria-label="Reset your password">
                    <label className="authx-field">Work email<input className="authx-input" type="text" inputMode="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required /></label>
                    {error && <div className="authx-msg bad" role="alert">{error}</div>}
                    <Button variant="primary" className="authx-submit" type="submit" disabled={busy || !email}>{busy ? 'Please wait...' : <><Icon name="send" size={18} />Email me a link</>}</Button>
                  </form>
                )}
                <button type="button" className="authx-link" onClick={() => { setMode('login'); setError(''); setSent(''); }}>Back to sign in</button>
              </>
            ) : (
              <>
                <h2 className="authx-title">{mode === 'signup' ? 'Create your account' : 'Welcome back'}</h2>
                <p className="authx-lead">{mode === 'signup' ? (invited ? `You were invited with ${invited}. Create your account with that email, or use Continue with Google with the same address.` : 'Use your Concretio work email. Your progress is saved to your account and follows you to any device.') : 'Sign in to pick up where you left off.'}</p>
                {googleOn && (
                  <>
                    <a className="btn authx-google" href="/api/auth/google">Continue with Google</a>
                    <p className="authx-or">or use your email and password</p>
                  </>
                )}
                <form onSubmit={submit} className="authx-form" aria-label={mode === 'login' ? 'Sign in' : 'Create account'}>
                  {mode === 'signup' && (
                    <label className="authx-field">Name<input className="authx-input" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" /></label>
                  )}
                  <label className="authx-field">Work email<input className="authx-input" type="text" inputMode="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required /></label>
                  <PasswordField label="Password" value={password} onChange={setPassword} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'} required />
                  {mode === 'login' && <button type="button" className="authx-link authx-forgot" onClick={() => { setMode('forgot'); setError(''); setSent(''); }}>Forgot password?</button>}
                  {error && <div className="authx-msg bad" role="alert">{error}</div>}
                  <Button variant="primary" className="authx-submit" type="submit" disabled={busy || !email || !password}>{busy ? 'Please wait...' : <><Icon name={mode === 'login' ? 'login' : 'userCheck'} size={18} />{mode === 'login' ? 'Sign in' : 'Create account and continue'}</>}</Button>
                </form>
              </>
            )}
          </div>
          <Foot />
        </main>
      </div>
    </div>
  );
}

/** The page a reset link opens (#/reset/<token>). Stands on its own, signed in or not. */
export function ResetPage({ token }: { token?: string }) {
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mismatch = again.length > 0 && again !== password;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== again) { setError('The two passwords are not the same.'); return; }
    setBusy(true); setError('');
    const err = await resetPassword(token ?? '', password);
    setBusy(false);
    if (err) setError(err);
    else window.location.hash = '#/';
  };
  return (
    <div className="authx">
      <div className="authx-book">
        <LeftPage />
        <main className="authx-panel" id="main">
          <div className="authx-top"><Brand /></div>
          <div className="authx-body">
            <h2 className="authx-title">Set a new password</h2>
            <p className="authx-lead">At least 8 characters. Your other sessions are signed out, and a locked account is unlocked.</p>
            <form onSubmit={submit} className="authx-form" aria-label="Set a new password">
              <PasswordField label="New password" value={password} onChange={setPassword} autoComplete="new-password" required minLength={8} />
              <PasswordField label="Type it again" value={again} onChange={setAgain} autoComplete="new-password" required invalid={mismatch} />
              {mismatch && <p className="authx-hint" role="status">The two passwords are not the same yet.</p>}
              {error && <div className="authx-msg bad" role="alert">{error}</div>}
              <Button variant="primary" className="authx-submit" type="submit" disabled={busy || password.length < 8 || password !== again}>{busy ? 'Saving...' : <><Icon name="lock" size={18} />Save and sign in</>}</Button>
            </form>
            <a className="authx-link" href="#/">Back to sign in</a>
          </div>
          <Foot />
        </main>
      </div>
    </div>
  );
}
