import { useState, useEffect, useCallback } from 'react';
import Head from 'next/head';

const STATUSES = ['open', 'in_progress', 'resolved', 'closed'];
const LABEL = { open: 'Open', in_progress: 'In progress', resolved: 'Resolved', closed: 'Closed' };
const BADGE = { open: 'badge-yellow', in_progress: 'badge-blue', resolved: 'badge-green', closed: 'badge-gray' };

function when(d) {
  const t = new Date(d); if (isNaN(t)) return '';
  const mins = Math.floor((Date.now() - t.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 1440) return `${Math.floor(mins / 60)} h ago`;
  return t.toLocaleDateString();
}

export default function Support() {
  const [data, setData] = useState({ tickets: [], counts: {} });
  const [status, setStatus] = useState('open');
  const [selected, setSelected] = useState(null);
  const [reply, setReply] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);

  const load = useCallback(async (keepId) => {
    setLoading(true);
    const r = await fetch(`/api/support?status=${status}`);
    if (r.ok) {
      const d = await r.json();
      setData(d);
      if (keepId) setSelected(d.tickets.find(t => t._id === keepId) || null);
    }
    setLoading(false);
  }, [status]);

  useEffect(() => { load(); setSelected(null); /* eslint-disable-next-line */ }, [status]);
  // Keep an open conversation fresh while you are reading it.
  useEffect(() => {
    if (!selected) return undefined;
    const id = setInterval(() => load(selected._id), 20000);
    return () => clearInterval(id);
  }, [selected, load]);

  const act = async (body) => {
    setBusy(body.action); setMsg(null);
    const r = await fetch('/api/support', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy('');
    setMsg({ ok: r.ok, text: d.message || d.error || (r.ok ? 'Done.' : 'Something went wrong.') });
    if (r.ok) await load(body.ticketId);
    return r.ok;
  };

  const sendReply = async () => {
    if (!reply.trim()) return;
    if (await act({ action: 'reply', ticketId: selected._id, message: reply })) setReply('');
  };

  const openTicket = (t) => { setSelected(t); setNote(t.adminNote || ''); setReply(''); setMsg(null); if (t.unread) act({ action: 'mark_read', ticketId: t._id }); };

  return (
    <>
      <Head><title>Support | Bitget FX Markets Admin</title></Head>
      <h1 className="page-title">💬 Support</h1>
      <p className="muted" style={{ marginBottom: '1rem' }}>
        Replies you write here appear in the customer&apos;s own Support page on the site. Nothing is emailed.
      </p>

      <div style={{ display: 'flex', gap: '.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        {STATUSES.map(s => (
          <button key={s} className={`btn btn-sm ${status === s ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setStatus(s)}>
            {LABEL[s]} ({data.counts?.[s] ?? 0})
          </button>
        ))}
        {data.counts?.unread > 0 && <span className="badge badge-yellow" style={{ alignSelf: 'center' }}>{data.counts.unread} unread</span>}
      </div>

      {msg && (
        <div className="card" style={{ marginBottom: '1rem', borderColor: msg.ok ? 'rgba(0,255,170,0.3)' : 'rgba(255,80,80,0.3)', color: msg.ok ? '#00ffaa' : '#ff5050' }}>
          {msg.text}
        </div>
      )}

      <div className={selected ? 'md-split md-split-lg' : ''}>
        <div className="card" style={{ padding: 0 }}>
          {loading ? <div className="empty-state"><div className="spinner" style={{ margin: '0 auto .75rem' }} />Loading...</div>
            : data.tickets.length === 0 ? <div className="empty-state">No {LABEL[status].toLowerCase()} tickets.</div> : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Last message</th><th>User</th><th>Subject</th><th>Ref</th><th></th></tr></thead>
                  <tbody>
                    {data.tickets.map(t => (
                      <tr key={t._id} style={{ cursor: 'pointer', background: selected?._id === t._id ? 'rgba(0,255,170,0.03)' : '' }} onClick={() => openTicket(t)}>
                        <td className="muted" style={{ fontSize: '.75rem', whiteSpace: 'nowrap' }}>
                          {when(t.lastMessageAt)} {t.unread && <span className="badge badge-yellow" style={{ marginLeft: '.3rem' }}>new</span>}
                        </td>
                        <td>
                          <div style={{ fontSize: '.82rem', fontWeight: 600, wordBreak: 'break-all' }}>{t.email}</div>
                          <div className="muted" style={{ fontSize: '.7rem' }}>{t.name}</div>
                        </td>
                        <td style={{ fontSize: '.82rem' }}>{t.subject}</td>
                        <td className="mono muted" style={{ fontSize: '.72rem' }}>{t.ref}</td>
                        <td><button className="btn btn-secondary btn-sm">Open →</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
        </div>

        {selected && (
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '.5rem', marginBottom: '.75rem' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700 }}>{selected.subject}</div>
                <div className="muted" style={{ fontSize: '.78rem', wordBreak: 'break-all' }}>{selected.email} · {selected.name}</div>
                <div className="mono muted" style={{ fontSize: '.7rem' }}>
                  {selected.ref}{selected.walletAddress ? ` · ${selected.walletAddress.slice(0, 10)}...${selected.walletAddress.slice(-4)}` : ''}
                </div>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={() => setSelected(null)}>✕</button>
            </div>

            <div style={{ maxHeight: '45vh', overflowY: 'auto', padding: '.5rem 0', marginBottom: '.75rem', borderTop: '1px solid rgba(255,255,255,0.06)', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
              {selected.messages.map((m, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: m.from === 'support' ? 'flex-end' : 'flex-start', marginBottom: '.5rem' }}>
                  <div style={{ maxWidth: '85%' }}>
                    <div style={{
                      background: m.from === 'support' ? 'rgba(0,255,170,0.07)' : 'rgba(255,255,255,0.04)',
                      border: '1px solid rgba(255,255,255,0.07)', borderRadius: 10, padding: '.55rem .75rem',
                      fontSize: '.82rem', lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                    }}>{m.body}</div>
                    <div className="muted" style={{ fontSize: '.67rem', marginTop: '.15rem', textAlign: m.from === 'support' ? 'right' : 'left' }}>
                      {m.from === 'support' ? `You${m.by ? ` (${m.by})` : ''}` : selected.name} · {when(m.at)}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {selected.status === 'closed' ? (
              <div className="muted" style={{ fontSize: '.8rem', marginBottom: '.75rem' }}>This ticket is closed. Reopen it to reply.</div>
            ) : (
              <>
                <textarea className="input" rows={4} placeholder="Write your reply — the customer sees this in their Support page"
                  value={reply} onChange={e => setReply(e.target.value)} style={{ marginBottom: '.6rem' }} />
                <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', marginBottom: '.75rem' }}
                  onClick={sendReply} disabled={!!busy || !reply.trim()}>
                  {busy === 'reply' ? 'Sending...' : 'Send reply'}
                </button>
              </>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '.5rem', marginBottom: '.85rem' }}>
              {STATUSES.filter(s => s !== selected.status).map(s => (
                <button key={s} className={`btn btn-sm ${s === 'resolved' ? 'btn-success' : s === 'closed' ? 'btn-danger' : 'btn-secondary'}`}
                  style={{ justifyContent: 'center' }} disabled={!!busy}
                  onClick={() => act({ action: 'status', ticketId: selected._id, status: s })}>
                  Mark {LABEL[s].toLowerCase()}
                </button>
              ))}
            </div>

            <div className="input-label">Private note (the customer never sees this)</div>
            <textarea className="input" rows={2} value={note} onChange={e => setNote(e.target.value)} style={{ marginBottom: '.5rem' }} />
            <button className="btn btn-secondary btn-sm" disabled={!!busy} onClick={() => act({ action: 'note', ticketId: selected._id, adminNote: note })}>
              {busy === 'note' ? 'Saving...' : 'Save note'}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
