import { useState, useEffect, useCallback } from 'react';
import Head from 'next/head';
import Icon from '../components/Icon';
import { SUPPORT_PHONE_DISPLAY, SUPPORT_PHONE_URL, SUPPORT_WHATSAPP_URL } from '../lib/siteInfo';

const STATUS_LABEL = { open: 'Waiting for reply', in_progress: 'We are on it', resolved: 'Resolved', closed: 'Closed' };
const STATUS_COLOR = { open: 'var(--warning)', in_progress: 'var(--info)', resolved: 'var(--accent)', closed: 'var(--text3)' };

function when(d) {
  const t = new Date(d); if (isNaN(t)) return '';
  const mins = Math.floor((Date.now() - t.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 1440) return `${Math.floor(mins / 60)} h ago`;
  return t.toLocaleDateString();
}

function Bubble({ m }) {
  const mine = m.from === 'customer';
  return (
    <div style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start', marginBottom: '.6rem' }}>
      <div style={{ maxWidth: '82%' }}>
        <div style={{
          background: mine ? 'var(--accent-bg)' : 'var(--surface)',
          border: `1px solid ${mine ? 'var(--border-strong)' : 'var(--border)'}`,
          borderRadius: mine ? '12px 12px 4px 12px' : '12px 12px 12px 4px',
          padding: '.6rem .8rem', fontSize: '.85rem', lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
        }}>
          {m.body}
        </div>
        <div style={{ fontSize: '.68rem', color: 'var(--text3)', marginTop: '.2rem', textAlign: mine ? 'right' : 'left' }}>
          {mine ? 'You' : 'Bitget FX Markets Support'} · {when(m.at)}
        </div>
      </div>
    </div>
  );
}

export default function Support({ walletAddress, walletConnected, onConnect, userEmail }) {
  const [tickets, setTickets] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [reply, setReply] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    if (!walletAddress) { setTickets([]); return; }
    try {
      // The server reads the account from the session cookie.
      const r = await fetch('/api/support');
      const d = await r.json();
      if (r.ok) setTickets(d.tickets || []);
      else setTickets([]);
    } catch (_) { setTickets([]); }
  }, [walletAddress]);

  useEffect(() => { load(); }, [load]);
  // While a conversation is open, check for a reply every 20 seconds.
  useEffect(() => {
    if (!openId) return undefined;
    const id = setInterval(load, 20000);
    return () => clearInterval(id);
  }, [openId, load]);
  useEffect(() => { if (userEmail && !form.email) setForm(f => ({ ...f, email: userEmail })); }, [userEmail]);

  const post = async (body) => {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch('/api/support', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json();
      setBusy(false);
      if (!r.ok) { setMsg({ ok: false, text: d.error || 'Something went wrong.' }); return null; }
      return d;
    } catch (_) { setBusy(false); setMsg({ ok: false, text: 'Network error. Please try again.' }); return null; }
  };

  const createTicket = async () => {
    const d = await post({ action: 'create', ...form });
    if (d) {
      setMsg({ ok: true, text: d.message });
      setForm({ name: '', email: userEmail || '', subject: '', message: '' });
      setShowNew(false);
      await load();
      if (d.ticketId) setOpenId(d.ticketId);
    }
  };

  const sendReply = async () => {
    if (!reply.trim()) return;
    const d = await post({ action: 'reply', ticketId: openId, message: reply });
    if (d) { setReply(''); await load(); }
  };

  const open = tickets?.find(t => t.id === openId) || null;

  return (
    <>
      <Head><title>Support | Bitget FX Markets</title></Head>
      <div className="page-head">
        <div>
          <h1 className="page-title">Support</h1>
          <div className="page-sub">Send us a message and we will reply here, usually within 24 hours.</div>
        </div>
      </div>

      <div style={{ maxWidth: 680 }}>
        {msg && (
          <div style={{ marginBottom: '1rem', padding: '.7rem .9rem', borderRadius: 10, fontSize: '.85rem',
            background: msg.ok ? 'var(--accent-bg)' : 'var(--danger-bg)', color: msg.ok ? 'var(--accent)' : 'var(--danger)' }}>
            {msg.text}
          </div>
        )}

        {!open && !showNew && (
          <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '.85rem', flexWrap: 'wrap', padding: '.85rem 1rem', marginBottom: '1rem' }}>
            <div className="icon-tile"><Icon name="whatsapp" size={20} /></div>
            <div style={{ flex: '1 1 160px', minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: '.88rem' }}>WhatsApp or call us</div>
              <div style={{ fontSize: '.8rem', color: 'var(--text2)' }}>{SUPPORT_PHONE_DISPLAY}</div>
            </div>
            <div style={{ display: 'flex', gap: '.5rem' }}>
              <a href={SUPPORT_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm"><Icon name="whatsapp" size={15} /> WhatsApp</a>
              <a href={SUPPORT_PHONE_URL} className="btn btn-secondary btn-sm"><Icon name="phone" size={15} /> Call</a>
            </div>
          </div>
        )}

        {!walletConnected ? (
          <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
            <div className="empty-icon"><Icon name="chat" size={22} /></div>
            <div className="empty-title">Sign in to message support</div>
            <div style={{ color: 'var(--text2)', fontSize: '.85rem', marginBottom: '1.25rem' }}>
              Signing in means your conversation stays on your account, so you can read our reply right here.
            </div>
            <button className="btn btn-primary" onClick={onConnect}>Sign in</button>
          </div>
        ) : open ? (
          <div className="card" style={{ padding: 0 }}>
            <div style={{ padding: '.9rem 1.1rem', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: '.75rem' }}>
              <button className="btn btn-secondary btn-sm" onClick={() => { setOpenId(null); setReply(''); }}>← Back</button>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: '.9rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{open.subject}</div>
                <div style={{ fontSize: '.72rem', color: 'var(--text3)' }}>
                  {open.ref} · <span style={{ color: STATUS_COLOR[open.status] }}>{STATUS_LABEL[open.status] || open.status}</span>
                </div>
              </div>
            </div>

            <div style={{ padding: '1rem 1.1rem', maxHeight: '55vh', overflowY: 'auto' }}>
              {open.messages.map((m, i) => <Bubble key={i} m={m} />)}
              {open.messages.length === 1 && open.messages[0].from === 'customer' && (
                <div style={{ textAlign: 'center', fontSize: '.75rem', color: 'var(--text3)', padding: '.5rem 0' }}>
                  Waiting for a reply. We usually answer within 24 hours.
                </div>
              )}
            </div>

            {open.status === 'closed' ? (
              <div style={{ padding: '.9rem 1.1rem', borderTop: '1px solid var(--border)', fontSize: '.8rem', color: 'var(--text3)' }}>
                This conversation is closed. Start a new one if you still need help.
              </div>
            ) : (
              <div style={{ padding: '.9rem 1.1rem', borderTop: '1px solid var(--border)' }}>
                <textarea className="input" rows={3} placeholder="Write a message..." value={reply}
                  onChange={e => setReply(e.target.value)} style={{ marginBottom: '.6rem' }} />
                <button className="btn btn-primary btn-full" onClick={sendReply} disabled={busy || !reply.trim()}>
                  {busy ? 'Sending...' : 'Send message'}
                </button>
              </div>
            )}
          </div>
        ) : showNew ? (
          <div className="card">
            <div style={{ fontWeight: 700, marginBottom: '1rem' }}>New message</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '.85rem', marginBottom: '.85rem' }}>
              <div>
                <div className="input-label">Name *</div>
                <input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <div className="input-label">Email *</div>
                <input className="input" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
              </div>
            </div>
            <div className="input-label">Subject</div>
            <input className="input" value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })}
              placeholder="What is this about?" style={{ marginBottom: '.85rem' }} />
            <div className="input-label">Message *</div>
            <textarea className="input" rows={5} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })}
              placeholder="Tell us what you need help with" style={{ marginBottom: '1rem' }} />
            <div style={{ display: 'flex', gap: '.6rem' }}>
              <button className="btn btn-secondary btn-full" onClick={() => setShowNew(false)} disabled={busy}>Cancel</button>
              <button className="btn btn-primary btn-full" onClick={createTicket} disabled={busy || !form.name.trim() || !form.email.trim() || !form.message.trim()}>
                {busy ? 'Sending...' : 'Send message'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <button className="btn btn-primary" style={{ marginBottom: '1rem' }} onClick={() => { setShowNew(true); setMsg(null); }}>
              <Icon name="plus" size={16} /> New message
            </button>
            {tickets === null ? (
              <div className="card" style={{ textAlign: 'center', color: 'var(--text3)', fontSize: '.85rem' }}>Loading...</div>
            ) : tickets.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
                <div className="empty-icon"><Icon name="chat" size={22} /></div>
                <div className="empty-title">No messages yet</div>
                <div style={{ color: 'var(--text2)', fontSize: '.85rem' }}>Send us a message and our reply will appear here.</div>
              </div>
            ) : (
              <div className="card" style={{ padding: 0 }}>
                {tickets.map((t, i) => {
                  const last = t.messages[t.messages.length - 1];
                  const unread = last && last.from === 'support';
                  return (
                    <div key={t.id} onClick={() => setOpenId(t.id)} style={{
                      padding: '.9rem 1.1rem', cursor: 'pointer',
                      borderBottom: i < tickets.length - 1 ? '1px solid var(--border)' : 'none',
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.75rem', alignItems: 'baseline' }}>
                        <div style={{ fontWeight: 600, fontSize: '.88rem', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {t.subject}
                        </div>
                        <div style={{ fontSize: '.7rem', color: 'var(--text3)', flexShrink: 0 }}>{when(t.lastMessageAt)}</div>
                      </div>
                      <div style={{ fontSize: '.78rem', color: 'var(--text2)', marginTop: '.2rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {last ? `${last.from === 'support' ? 'Support: ' : ''}${last.body}` : ''}
                      </div>
                      <div style={{ marginTop: '.35rem', display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                        <span style={{ fontSize: '.7rem', color: STATUS_COLOR[t.status] }}>● {STATUS_LABEL[t.status] || t.status}</span>
                        <span style={{ fontSize: '.7rem', color: 'var(--text3)' }}>{t.ref}</span>
                        {unread && <span style={{ fontSize: '.65rem', fontWeight: 700, color: 'var(--accent)', background: 'var(--accent-bg)', borderRadius: 10, padding: '.1rem .45rem' }}>NEW REPLY</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
