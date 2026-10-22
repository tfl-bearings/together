import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import PublicLayout from '../components/PublicLayout';
import Icon from '../components/Icon';

// Opened from the reset email: /reset-password#token=...
// The token rides in the #fragment, which browsers never send to a server.
// It is moved into sessionStorage (so a refresh still works in this tab) and
// dropped from the address bar straight away. The page loads no third-party
// content and sends no Referer.
const KEY = 'bfxm_reset_token';
const MIN = 8;      // same rules as lib/passwordReset (the server checks again)
const MAX = 128;

export default function ResetPassword(props) {
  const { onLogin, onForgotPassword, onSessionEnded } = props;
  const router = useRouter();
  const [token, setToken] = useState(null);       // null = not read yet, '' = none
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [state, setState] = useState('form');     // 'form' | 'done' | 'invalid'

  useEffect(() => {
    const read = () => {
      let t = '';
      const m = window.location.hash.match(/token=([A-Za-z0-9_-]{43})(?:&|$)/);
      if (m) {
        t = m[1];
        try { sessionStorage.setItem(KEY, t); } catch (_) {}
        router.replace('/reset-password', undefined, { shallow: true, scroll: false });
      } else {
        try { t = sessionStorage.getItem(KEY) || ''; } catch (_) {}
      }
      setToken(t); setState('form'); setError('');
    };
    read();
    // A second link opened in this same tab only changes the #fragment, which
    // doesn't reload the page.
    const onHash = () => { if (/token=/.test(window.location.hash)) read(); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const forget = () => { try { sessionStorage.removeItem(KEY); } catch (_) {} };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (pw.length < MIN) { setError(`Use at least ${MIN} characters.`); return; }
    if (pw.length > MAX) { setError(`Use at most ${MAX} characters.`); return; }
    if (pw !== pw2) { setError("The two passwords don't match."); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/password-reset/confirm', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password: pw }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.success) {
        forget(); setPw(''); setPw2(''); setState('done');
        onSessionEnded?.();
      } else if (d.invalidToken) {
        forget(); setState('invalid');
      } else {
        setError(d.error || 'Something went wrong. Please try again.');
      }
    } catch (_) {
      setError('Network error. Please check your connection and try again.');
    }
    setBusy(false);
  };

  const requestNew = onForgotPassword
    ? <button type="button" className="btn btn-primary btn-full" onClick={onForgotPassword}>Send me a new link</button>
    : <Link href="/" className="btn btn-primary btn-full">Go to the home page</Link>;

  return (
    <PublicLayout {...props} title="Reset Password" description="Choose a new password for your Bitget FX Markets account.">
      <Head>
        <meta name="referrer" content="no-referrer" />
        <meta name="robots" content="noindex" />
      </Head>
      <style>{`
        .rp-wrap { max-width: 460px; margin: 0 auto; padding: 4.5rem 1rem 5rem; }
        .rp-card { padding: 2rem; border-radius: 20px; background: var(--surface2); border: 1px solid var(--border); box-shadow: var(--shadow-card); }
        .rp-icon { width: 52px; height: 52px; border-radius: 15px; display: grid; place-items: center; margin-bottom: 1.1rem; background: var(--accent-bg); color: var(--accent); }
        .rp-icon.bad { background: var(--warning-bg); color: var(--warning); }
        .rp-card h1 { font-size: 1.45rem; font-weight: 700; letter-spacing: -.025em; margin-bottom: .45rem; }
        .rp-card > p { color: var(--text2); font-size: .9rem; line-height: 1.6; margin-bottom: 1.4rem; }
        .rp-form { display: grid; gap: 1rem; }
        .rp-show { display: flex; align-items: center; gap: .45rem; font-size: .8rem; color: var(--text2); cursor: pointer; }
        .rp-note { font-size: .78rem; color: var(--text3); line-height: 1.55; }
        @media (max-width: 520px) { .rp-card { padding: 1.5rem 1.15rem; } .rp-wrap { padding-top: 2.5rem; } }
      `}</style>

      <section className="rp-wrap">
        <div className="rp-card">
          {token === null ? (
            <p style={{ margin: 0 }}>Loading…</p>
          ) : state === 'done' ? (
            <>
              <div className="rp-icon"><Icon name="check" size={26} /></div>
              <h1>Password changed</h1>
              <p>For your security you&apos;ve been logged out on every device. Log in with your new password.</p>
              {onLogin
                ? <button type="button" className="btn btn-primary btn-full" onClick={onLogin}>Log In</button>
                : <Link href="/" className="btn btn-primary btn-full">Go to the home page</Link>}
            </>
          ) : state === 'invalid' || !token ? (
            <>
              <div className="rp-icon bad"><Icon name="alert" size={26} /></div>
              <h1>{state === 'invalid' ? 'This link no longer works' : 'Open the link from your email'}</h1>
              <p>
                {state === 'invalid'
                  ? 'Reset links work once and expire after a short time, and sending a new one cancels the old ones. Ask for a new link and use the newest email.'
                  : 'To choose a new password, open the reset link we emailed you. If you no longer have it, ask for a new one.'}
              </p>
              {requestNew}
            </>
          ) : (
            <>
              <div className="rp-icon"><Icon name="shield" size={26} /></div>
              <h1>Set a new password</h1>
              <p>Choose a password you don&apos;t use on any other site.</p>
              <form className="rp-form" onSubmit={submit} noValidate>
                <label>
                  <span className="input-label" style={{ display: 'block' }}>New password</span>
                  <input className="input" type={show ? 'text' : 'password'} autoComplete="new-password" maxLength={MAX} value={pw}
                    onChange={e => setPw(e.target.value)} placeholder={`At least ${MIN} characters`} autoFocus />
                </label>
                <label>
                  <span className="input-label" style={{ display: 'block' }}>Confirm new password</span>
                  <input className="input" type={show ? 'text' : 'password'} autoComplete="new-password" maxLength={MAX} value={pw2}
                    onChange={e => setPw2(e.target.value)} placeholder="Type it again" />
                </label>
                <label className="rp-show">
                  <input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} /> Show passwords
                </label>
                {error && (
                  <div className="alert alert-danger" role="alert" style={{ marginBottom: 0 }}>
                    <Icon name="alert" size={16} /><div className="alert-body">{error}</div>
                  </div>
                )}
                <button type="submit" className="btn btn-primary btn-full" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
                <p className="rp-note">After the change you&apos;ll be logged out on every device, including this one.</p>
              </form>
            </>
          )}
        </div>
      </section>
    </PublicLayout>
  );
}
