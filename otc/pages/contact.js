import Link from 'next/link';
import { useEffect, useState } from 'react';
import PublicLayout, { PageHero } from '../components/PublicLayout';
import Icon from '../components/Icon';
import { SUPPORT_EMAIL, SUPPORT_PHONE_DISPLAY, SUPPORT_PHONE_URL, SUPPORT_WHATSAPP_URL } from '../lib/siteInfo';

// Sends a support ticket through /api/support. When the visitor is logged in,
// the server links the ticket to their account (from the session cookie) and
// our reply shows on their Support page. Nothing is emailed by the system, so
// the page never promises an email reply.

const TOPICS = ['General question', 'Account & verification', 'Deposits', 'Withdrawals', 'Trading', 'Technical problem'];
const MAX = { name: 80, email: 120, message: 4000 };   // same caps as /api/support

export default function Contact(props) {
  const { walletConnected, userEmail, onLogin } = props;
  const [form, setForm] = useState({ name: '', email: '', topic: TOPICS[0], message: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(null);   // { ref, linked }

  useEffect(() => {
    if (userEmail) setForm(f => (f.email ? f : { ...f, email: userEmail }));
  }, [userEmail]);

  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const name = form.name.trim();
    const email = form.email.trim();
    const message = form.message.trim();
    if (!name || !email || !message) { setError('Please fill in your name, email and message.'); return; }
    if (!/^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(email)) { setError('Please enter a valid email address.'); return; }
    if (message.length < 2) { setError('Please write a message.'); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create', name, email, subject: form.topic, message }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.success) setError(d.error || 'Your message could not be sent. Please try again.');
      else { setSent({ ref: d.ref || '', linked: !!d.linkedToAccount }); setForm(f => ({ ...f, message: '' })); }
    } catch (_) {
      setError('Network error. Please check your connection and try again.');
    }
    setBusy(false);
  };

  return (
    <PublicLayout {...props} title="Contact Us" description="Contact the Bitget FX Markets support team about your account, deposits, withdrawals or trading.">
      <style>{`
        .ct-layout { display: grid; grid-template-columns: 1.35fr .9fr; gap: 1.5rem; align-items: start; }
        .ct-form-card { padding: 2rem; border-radius: 20px; background: var(--surface2); border: 1px solid var(--border); }
        .ct-form-card h2 { font-size: 1.3rem; font-weight: 700; letter-spacing: -.02em; margin-bottom: .35rem; }
        .ct-form-card > p { color: var(--text2); font-size: .9rem; margin-bottom: 1.5rem; }
        .ct-side { display: grid; gap: 1rem; }
        .ct-side .pub-card { padding: 1.4rem 1.35rem; }
        .ct-side .pub-card h3 { display: flex; align-items: center; gap: .55rem; }
        .ct-side .pub-card h3 svg { color: var(--accent); }
        .ct-actions { display: flex; gap: .6rem; flex-wrap: wrap; margin-top: 1rem; }
        .ct-sent { text-align: center; padding: 1.5rem .5rem; }
        .ct-sent-icon { width: 56px; height: 56px; border-radius: 16px; display: grid; place-items: center; margin: 0 auto 1rem; background: var(--accent-bg); color: var(--accent); }
        .ct-ref { font-family: var(--font-mono); font-weight: 700; color: var(--text); }
        @media (max-width: 900px) { .ct-layout { grid-template-columns: 1fr; } .ct-form-card { padding: 1.5rem 1.25rem; } }
      `}</style>

      <PageHero eyebrow="Get in touch" icon="chat" title="Contact Us"
        lead="Questions about your account, deposits, withdrawals or trading? Send us a message and our support team will pick it up." />

      <section className="pub-section">
        <div className="ct-layout">
          <div className="ct-form-card">
            {sent ? (
              <div className="ct-sent" role="status">
                <div className="ct-sent-icon"><Icon name="check" size={26} /></div>
                <h2>Message sent</h2>
                {sent.ref && <p style={{ color: 'var(--text2)', marginTop: '.5rem' }}>Your reference is <span className="ct-ref">{sent.ref}</span>. Keep it in case you need to follow up.</p>}
                {sent.linked ? (
                  <p style={{ color: 'var(--text2)', marginTop: '.75rem' }}>It is linked to your account, and our reply will appear on your Support page.</p>
                ) : (
                  <p style={{ color: 'var(--text2)', marginTop: '.75rem' }}>
                    You weren&apos;t logged in, so this message isn&apos;t linked to an account and our reply can&apos;t appear on a Support page.
                    If you have an account, you can also log in and message us from Support, email {SUPPORT_EMAIL}, or WhatsApp us on {SUPPORT_PHONE_DISPLAY}.
                  </p>
                )}
                <div className="ct-actions" style={{ justifyContent: 'center' }}>
                  {sent.linked && <Link href="/support" className="btn btn-primary">Open Support</Link>}
                  <button type="button" className="btn btn-secondary" onClick={() => setSent(null)}>Send another message</button>
                </div>
              </div>
            ) : (
              <>
                <h2>Send us a message</h2>
                <p>All fields are required.</p>
                <form className="pub-form" onSubmit={submit} noValidate>
                  <div className="pub-form-row">
                    <label>
                      <span className="input-label" style={{ display: 'block' }}>Name</span>
                      <input className="input" name="name" autoComplete="name" maxLength={MAX.name} value={form.name} onChange={set('name')} placeholder="Your name" />
                    </label>
                    <label>
                      <span className="input-label" style={{ display: 'block' }}>Email</span>
                      <input className="input" name="email" type="email" autoComplete="email" maxLength={MAX.email} value={form.email} onChange={set('email')} placeholder="you@example.com" />
                    </label>
                  </div>
                  <label>
                    <span className="input-label" style={{ display: 'block' }}>Topic</span>
                    <select className="input" name="topic" value={form.topic} onChange={set('topic')}>
                      {TOPICS.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </label>
                  <label>
                    <span className="input-label" style={{ display: 'block' }}>Message</span>
                    <textarea className="input" name="message" maxLength={MAX.message} value={form.message} onChange={set('message')}
                      placeholder="How can we help? For a deposit, include the transaction hash." />
                    <div className="pub-count">{form.message.length.toLocaleString('en-US')} / {MAX.message.toLocaleString('en-US')}</div>
                  </label>
                  {error && (
                    <div className="alert alert-danger" role="alert" style={{ marginBottom: 0 }}>
                      <Icon name="alert" size={16} /><div className="alert-body">{error}</div>
                    </div>
                  )}
                  <button type="submit" className="btn btn-primary btn-full" disabled={busy}>
                    {busy ? 'Sending…' : <>Send Message <Icon name="arrow" size={16} /></>}
                  </button>
                  <p className="pub-note">See our <Link href="/privacy" className="pub-link" style={{ display: 'inline', fontWeight: 500 }}>Privacy Policy</Link> for how we handle your details.</p>
                </form>
              </>
            )}
          </div>

          <div className="ct-side">
            <div className="pub-card flat">
              <h3><Icon name="chat" size={18} /> {walletConnected ? 'You are logged in' : 'Have an account?'}</h3>
              {walletConnected ? (
                <>
                  <p>Messages you send now are linked to your account, and our replies appear on your Support page.</p>
                  <div className="ct-actions"><Link href="/support" className="btn btn-secondary btn-sm">Open Support</Link></div>
                </>
              ) : (
                <>
                  <p>Log in before you write, so your message is linked to your account and our reply appears on your Support page.</p>
                  <div className="ct-actions">
                    {onLogin
                      ? <button type="button" className="btn btn-secondary btn-sm" onClick={onLogin}>Log In</button>
                      : <Link href="/support" className="btn btn-secondary btn-sm">Log In</Link>}
                  </div>
                </>
              )}
            </div>

            <div className="pub-card flat">
              <h3><Icon name="whatsapp" size={18} /> WhatsApp or call</h3>
              <p>
                <a href={SUPPORT_PHONE_URL} className="pub-link" style={{ display: 'inline' }}>{SUPPORT_PHONE_DISPLAY}</a>
              </p>
              <p>Message us on WhatsApp or call the same number. For questions about an account, tell us the email you registered with.</p>
              <div className="ct-actions">
                <a href={SUPPORT_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm"><Icon name="whatsapp" size={15} /> Chat on WhatsApp</a>
                <a href={SUPPORT_PHONE_URL} className="btn btn-secondary btn-sm"><Icon name="phone" size={15} /> Call</a>
              </div>
            </div>

            <div className="pub-card flat">
              <h3><Icon name="mail" size={18} /> Email us</h3>
              <p>
                <a href={`mailto:${SUPPORT_EMAIL}`} className="pub-link" style={{ display: 'inline', wordBreak: 'break-all' }}>{SUPPORT_EMAIL}</a>
              </p>
              <p>For questions about an account, write from the email address you registered with.</p>
            </div>

            <div className="pub-card flat">
              <h3><Icon name="search" size={18} /> Find answers fast</h3>
              <p>Most questions about deposits, withdrawals, fees and trading are answered in the FAQ and the Learning Center.</p>
              <div className="ct-actions">
                <Link href="/faq" className="btn btn-secondary btn-sm">FAQ</Link>
                <Link href="/resources" className="btn btn-secondary btn-sm">Learning Center</Link>
              </div>
            </div>

            <div className="pub-card flat">
              <h3><Icon name="shield" size={18} /> Stay safe</h3>
              <p>We will never ask for your password, your wallet&apos;s seed phrase or private key, including on WhatsApp or by phone. Don&apos;t share them with anyone, including people who say they are from our team. Our support number is {SUPPORT_PHONE_DISPLAY}: check the number before you reply to anyone claiming to be us.</p>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
