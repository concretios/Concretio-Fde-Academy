import { useEffect, useState } from 'react';
import { LOGO_FULL } from '../components/Sidebar';
import { requestReset, resetPassword, signIn } from '../lib/auth';
import { Button } from '../ui';

const SEEN_KEY = 'cca-has-account';
const POINTS: [string, string][] = [
  ['Onboarding for new joiners', 'Everything you need in your first week, in short lessons.'],
  ['The FDE Program', 'Learn Claude Code the way client teams use it, with hands-on practice.'],
  ['Progress that follows you', 'Quizzes, certificates and your progress, saved to your account.'],
];

/** The first page for anyone who is not signed in. The whole academy sits behind it. */
export function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>(() => { try { return localStorage.getItem(SEEN_KEY) === '1' ? 'login' : 'signup'; } catch { return 'signup'; } });
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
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
    const err = await signIn(mode, email, password, name);
    setBusy(false);
    if (err) setError(err);
    else { try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* ignore */ } }
  };

  return (
    <div className="authwrap">
      <aside className="authside">
        <img src={LOGO_FULL} alt="Concretio" height={30} />
        <div className="authpitch">
          <div className="kicker">Concretio Academy</div>
          <h1>Learn what you need at Concretio, one course at a time.</h1>
          <ul>
            {POINTS.map(([t, d]) => <li key={t}><b>{t}</b><span>{d}</span></li>)}
          </ul>
        </div>
        <small>Concretio Academy</small>
      </aside>

      <main className="authmain" id="main">
        <div className="authcard">
          {mode === 'forgot' ? (
            <>
              <h2>Reset your password</h2>
              <p className="muted small">Type the email you sign in with. We will send you a link to set a new password. It also unlocks a locked account.</p>
              {sent ? (
                <div className="feedback ok" role="status">{sent}</div>
              ) : (
                <form onSubmit={submit} className="stack" aria-label="Reset your password">
                  <label>Work email<input type="text" inputMode="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required /></label>
                  {error && <div className="feedback bad" role="alert">{error}</div>}
                  <Button variant="primary" type="submit" disabled={busy || !email}>{busy ? 'Please wait...' : 'Email me a link'}</Button>
                </form>
              )}
              <button type="button" className="linkbtn" style={{ marginTop: 14 }} onClick={() => { setMode('login'); setError(''); setSent(''); }}>Back to sign in</button>
            </>
          ) : (<>
          <div className="seg" role="tablist" aria-label="Account">
            <button role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'on' : ''} onClick={() => { setMode('signup'); setError(''); }}>Create account</button>
            <button role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'on' : ''} onClick={() => { setMode('login'); setError(''); }}>Sign in</button>
          </div>
          <h2>{mode === 'signup' ? 'Create your account' : 'Welcome back'}</h2>
          <p className="muted small">{mode === 'signup' ? 'Use your Concretio work email. Your progress is saved to your account and follows you to any device.' : 'Sign in to pick up where you left off.'}</p>
          {googleOn && (
            <>
              <a className="btn" href="/api/auth/google" style={{ display: 'block', textAlign: 'center', marginBottom: 4 }}>Continue with Google</a>
              <p className="small muted" style={{ textAlign: 'center', margin: '10px 0' }}>or use your email and password</p>
            </>
          )}
          <form onSubmit={submit} className="stack" aria-label={mode === 'login' ? 'Sign in' : 'Create account'}>
            {mode === 'signup' && (
              <label>Name<input type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" /></label>
            )}
            <label>Work email<input type="text" inputMode="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required /></label>
            <label>Password
              <input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'} required style={{ width: '100%', background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 9, padding: '8px 10px', font: 'inherit' }} />
            </label>
            {mode === 'login' && <button type="button" className="linkbtn small" style={{ alignSelf: 'flex-start', justifySelf: 'start', marginTop: -4 }} onClick={() => { setMode('forgot'); setError(''); setSent(''); }}>Forgot password?</button>}
            {error && <div className="feedback bad" role="alert">{error}</div>}
            <Button variant="primary" type="submit" disabled={busy || !email || !password}>{busy ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account and continue'}</Button>
          </form>
          </>)}
        </div>
      </main>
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
    <div className="authwrap single">
      <main className="authmain" id="main">
        <div className="authcard">
          <img src={LOGO_FULL} alt="Concretio" height={28} style={{ marginBottom: 14 }} />
          <h2>Set a new password</h2>
          <p className="muted small">At least 8 characters. Your other sessions are signed out, and a locked account is unlocked.</p>
          <form onSubmit={submit} className="stack" aria-label="Set a new password">
            <label>New password<input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} /></label>
            <label>Type it again<input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required aria-invalid={mismatch} /></label>
            {mismatch && <p className="small warnText" role="status">The two passwords are not the same yet.</p>}
            {error && <div className="feedback bad" role="alert">{error}</div>}
            <Button variant="primary" type="submit" disabled={busy || password.length < 8 || password !== again}>{busy ? 'Saving...' : 'Save and sign in'}</Button>
          </form>
          <a className="small" href="#/" style={{ display: 'inline-block', marginTop: 14 }}>Back to sign in</a>
        </div>
      </main>
    </div>
  );
}
