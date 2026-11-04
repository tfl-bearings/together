import { useState, useEffect, useRef } from 'react';
import Head from 'next/head';

const fmtDate = d => (d ? new Date(d).toLocaleDateString() : '—');
const JSON_HEADERS = { 'Content-Type': 'application/json' };

function AccessBadge({ access }) {
  if (access?.active) return <span className="badge badge-green">Active until {fmtDate(access.expiresAt)}</span>;
  if (access?.expiresAt) return <span className="badge badge-gray">Expired {fmtDate(access.expiresAt)}</span>;
  return <span className="badge badge-gray">No access</span>;
}

function sourceOf(c) {
  if (c.source === 'admin_grant') return 'Admin grant';
  if (c.grantSource === 'admin') return 'Claim, granted from Add user';
  return 'Customer claim';
}

// Searchable list of registered users; granting goes through the same backend grant as approving a claim.
function AddUserModal({ onClose, onGranted }) {
  const [q, setQ] = useState('');
  const [list, setList] = useState({ users: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);
  const latest = useRef(0);

  const search = async (term) => {
    const mine = ++latest.current;
    setLoading(true); setError('');
    try {
      const r = await fetch(`/api/bot-claims?view=users&q=${encodeURIComponent(term)}`);
      const d = await r.json().catch(() => ({}));
      if (mine !== latest.current) return; // a newer search has started
      if (!r.ok) throw new Error(d.error || 'Could not load users.');
      setList(d);
    } catch (e) {
      if (mine === latest.current) setError(e.message || 'Could not load users.');
    }
    if (mine === latest.current) setLoading(false);
  };
  useEffect(() => { const t = setTimeout(() => search(q), 250); return () => clearTimeout(t); /* eslint-disable-next-line */ }, [q]);

  const grant = async (u, confirmExtend = false) => {
    const who = u.email || u.walletAddress;
    if (!confirmExtend && !confirm(`Grant ${who} 30 days of AlgoBot free?\n\nAfter it ends, the normal price is charged from their balance.`)) return;
    setBusy(u.walletAddress); setMsg(null);
    try {
      const r = await fetch('/api/bot-claims', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ action: 'grant', walletAddress: u.walletAddress, confirmExtend }) });
      const d = await r.json().catch(() => ({}));
      if (r.status === 409 && d.code === 'ACTIVE_SUBSCRIPTION') {
        setBusy('');
        if (confirm(`${d.error}\n\nAdd 30 free days on top of their current subscription?`)) return grant(u, true);
        return;
      }
      setMsg({ ok: r.ok, text: d.message || d.error || 'Something went wrong.' });
      if (r.ok) { onGranted(); search(q); }
    } catch (_) {
      setMsg({ ok: false, text: 'Network error. It is safe to try again — a customer can never receive two free months.' });
    }
    setBusy('');
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 680 }} onClick={e => e.stopPropagation()}>
        <div className="modal-hd">
          <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>Grant AlgoBot free month</div>
          <div className="muted" style={{ fontSize: '.8rem', fontWeight: 400, marginTop: '.3rem', lineHeight: 1.5 }}>
            Pick a registered user. They get 30 days of AlgoBot on their account straight away — no claim needed. Each customer can receive the free month once.
          </div>
        </div>
        <div className="modal-body">
          <input className="input" style={{ width: '100%' }} autoFocus placeholder="Search by email or account id" value={q} onChange={e => setQ(e.target.value)} />
          {msg && <div style={{ marginTop: '.75rem', fontSize: '.82rem', color: msg.ok ? '#00D4AA' : '#ff5050' }}>{msg.text}</div>}
          <div style={{ marginTop: '.75rem', maxHeight: '50vh', overflowY: 'auto', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10 }}>
            {loading ? <div className="empty-state"><div className="spinner" style={{ margin: '0 auto .75rem' }} />Loading users...</div>
              : error ? <div className="empty-state" style={{ color: '#ff5050' }}>{error} <button className="btn btn-secondary btn-sm" onClick={() => search(q)}>Retry</button></div>
              : list.users.length === 0 ? <div className="empty-state">No users match “{q}”.</div>
              : list.users.map(u => (
                <div key={u.walletAddress} style={{ display: 'flex', alignItems: 'center', gap: '.75rem', padding: '.7rem .9rem', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '.85rem', fontWeight: 600, wordBreak: 'break-all' }}>{u.email || <span className="muted">(no email)</span>}</div>
                    <div className="mono muted" style={{ fontSize: '.68rem' }}>{u.walletAddress} · joined {fmtDate(u.createdAt)}</div>
                    <div style={{ marginTop: '.3rem', display: 'flex', gap: '.35rem', flexWrap: 'wrap' }}>
                      <AccessBadge access={u.access} />
                      {u.freeMonthGrantedAt && <span className="badge badge-yellow">Free month used {fmtDate(u.freeMonthGrantedAt)}</span>}
                    </div>
                  </div>
                  <button className="btn btn-success btn-sm" style={{ flexShrink: 0 }}
                    disabled={!!busy || !!u.freeMonthGrantedAt} onClick={() => grant(u)}
                    title={u.freeMonthGrantedAt ? 'This customer already received their free month' : ''}>
                    {busy === u.walletAddress ? 'Granting...' : 'Grant free month'}
                  </button>
                </div>
              ))}
          </div>
          {!loading && !error && list.total > list.users.length && (
            <div className="muted" style={{ fontSize: '.72rem', marginTop: '.5rem' }}>Showing {list.users.length} of {list.total} — search to narrow it down.</div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

export default function BotClaims() {
  const [tab, setTab] = useState('pending');
  const [data, setData] = useState({ claims: [], counts: {} });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [viewing, setViewing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);

  const load = async (status = tab) => {
    setLoading(true); setLoadError('');
    try {
      const r = await fetch(`/api/bot-claims?status=${status}`);
      const d = await r.json().catch(() => ({}));
      if (r.ok) setData(d); else setLoadError(d.error || 'Could not load claims.');
    } catch (_) { setLoadError('Network error — could not load claims.'); }
    setLoading(false);
  };
  useEffect(() => { load(tab); /* eslint-disable-next-line */ }, [tab]);

  const act = async (action, claimId, extra = {}) => {
    setBusy(claimId + action); setMsg(null);
    const r = await fetch('/api/bot-claims', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ action, claimId, ...extra }) }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : { error: 'Network error. Please try again.' };
    setBusy('');
    if (action === 'view') { if (r?.ok) setViewing({ ...d, claimId }); else setMsg({ ok: false, text: d.error || 'Could not open the screenshot.' }); return; }
    setMsg({ ok: !!r?.ok, text: d.message || d.error || 'Something went wrong.' });
    if (r?.ok) { setViewing(null); load(tab); }
  };

  const reject = (claimId) => {
    const reason = prompt('Why are you rejecting this claim? (the customer is not told automatically)');
    if (reason && reason.trim().length >= 3) act('reject', claimId, { reason: reason.trim() });
  };

  return (
    <>
      <Head><title>Free Month Claims | Bitway FX Markets Admin</title></Head>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
        <h1 className="page-title">🎟️ Free Month Claims</h1>
        <button className="btn btn-primary" onClick={() => setAdding(true)}>＋ Add user</button>
      </div>
      <p className="muted" style={{ marginBottom: '1rem' }}>
        Past AlgoBot subscribers asking for their free month. <b>Check the evidence against your old payment records before approving.</b> Approving grants 30 days free on that account; after it ends the normal price is charged from their balance.
        Use <b>Add user</b> to grant the free month to any registered user directly.
      </p>

      <div style={{ display: 'flex', gap: '.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        {['pending', 'approved', 'rejected'].map(s => (
          <button key={s} className={`btn btn-sm ${tab === s ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab(s)}>
            {s[0].toUpperCase() + s.slice(1)} ({data.counts?.[s] ?? 0})
          </button>
        ))}
      </div>

      {msg && <div className="card" style={{ marginBottom: '1rem', borderColor: msg.ok ? 'rgba(0,212,170,0.3)' : 'rgba(255,80,80,0.3)', color: msg.ok ? '#00D4AA' : '#ff5050' }}>{msg.text}</div>}

      <div className="card" style={{ padding: 0 }}>
        {loading ? <div className="empty-state"><div className="spinner" style={{ margin: '0 auto .75rem' }} />Loading...</div>
          : loadError ? <div className="empty-state" style={{ color: '#ff5050' }}>{loadError} <button className="btn btn-secondary btn-sm" onClick={() => load(tab)}>Retry</button></div>
          : data.claims.length === 0 ? <div className="empty-state">No {tab} claims.</div>
          : tab === 'approved' ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>User</th><th>Source</th><th>Granted</th><th>Free until</th><th>AlgoBot access now</th><th></th></tr></thead>
                <tbody>
                  {data.claims.map(c => (
                    <tr key={c._id}>
                      <td>
                        <div style={{ fontSize: '.8rem', fontWeight: 600, wordBreak: 'break-all' }}>{c.email || <span className="muted">(no email)</span>}</div>
                        <div className="mono muted" style={{ fontSize: '.68rem' }}>{c.walletAddress?.slice(0, 10)}...{c.walletAddress?.slice(-4)}</div>
                      </td>
                      <td style={{ fontSize: '.78rem' }}>{sourceOf(c)}</td>
                      <td className="muted" style={{ fontSize: '.75rem' }}>{fmtDate(c.reviewedAt)}<div style={{ fontSize: '.68rem' }}>{c.reviewedBy || ''}</div></td>
                      <td style={{ fontSize: '.78rem', color: '#00D4AA' }}>{fmtDate(c.grantedUntil)}</td>
                      <td><AccessBadge access={c.access} /></td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {c.txHash && (
                          <button className="btn btn-secondary btn-sm" disabled={busy === c._id + 'view'} onClick={() => act('view', c._id)}>
                            {busy === c._id + 'view' ? '...' : 'View proof'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Submitted</th><th>User</th><th>Solana wallet</th><th>Transaction</th><th>Note</th><th></th></tr></thead>
                <tbody>
                  {data.claims.map(c => (
                    <tr key={c._id}>
                      <td className="muted" style={{ fontSize: '.75rem' }}>{new Date(c.submittedAt).toLocaleString()}</td>
                      <td>
                        <div style={{ fontSize: '.8rem', fontWeight: 600, wordBreak: 'break-all' }}>{c.email || <span className="muted">(no email)</span>}</div>
                        <div className="mono muted" style={{ fontSize: '.68rem' }}>{c.walletAddress?.slice(0, 10)}...{c.walletAddress?.slice(-4)}</div>
                      </td>
                      <td className="mono" style={{ fontSize: '.72rem', wordBreak: 'break-all' }}>{c.solanaAddress}</td>
                      <td className="mono" style={{ fontSize: '.72rem' }}>
                        <a href={`https://solscan.io/tx/${c.txHash}`} target="_blank" rel="noopener noreferrer">{c.txHash?.slice(0, 10)}...{c.txHash?.slice(-6)}</a>
                      </td>
                      <td className="muted" style={{ fontSize: '.75rem', maxWidth: 200 }}>{c.note || '—'}{c.rejectionReason ? <div style={{ color: '#ff5050' }}>Rejected: {c.rejectionReason}</div> : null}{c.grantError ? <div style={{ color: '#ffaa00' }}>Last attempt: {c.grantError}</div> : null}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button className="btn btn-secondary btn-sm" disabled={busy === c._id + 'view'} onClick={() => act('view', c._id)}>
                          {busy === c._id + 'view' ? '...' : 'View proof'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </div>

      {adding && <AddUserModal onClose={() => setAdding(false)} onGranted={() => load(tab)} />}

      {viewing && (
        <div className="modal-overlay" onClick={() => setViewing(null)}>
          <div className="modal" style={{ maxWidth: 620 }} onClick={e => e.stopPropagation()}>
            <div className="modal-hd">
              <div className="modal-title">Proof of previous purchase</div>
              <div className="modal-sub">{viewing.email || '(no email)'}</div>
              <div className="mono muted" style={{ fontSize: '.7rem' }}>{viewing.walletAddress}</div>
            </div>
            <div className="modal-body">
              <div className="muted" style={{ fontSize: '.8rem', marginBottom: '.5rem' }}>
                Solana wallet: <span className="mono">{viewing.solanaAddress}</span><br />
                Transaction: <a className="mono" href={`https://solscan.io/tx/${viewing.txHash}`} target="_blank" rel="noopener noreferrer">{viewing.txHash}</a>
                {viewing.note ? <><br />Their note: {viewing.note}</> : null}
              </div>
              <img src={viewing.proofImageBase64} alt="Proof screenshot" style={{ width: '100%', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)' }} />
              <div className="muted" style={{ fontSize: '.75rem', marginTop: '.6rem' }}>A screenshot can be faked. Check the transaction on the explorer and against your own records before approving.</div>
            </div>
            <div className="modal-footer" style={{ display: 'flex', gap: '.5rem' }}>
              <button className="btn btn-secondary" onClick={() => setViewing(null)}>Close</button>
              {tab === 'pending' && <>
                <button className="btn btn-danger" disabled={!!busy} onClick={() => reject(viewing.claimId)}>✕ Reject</button>
                <button className="btn btn-success" disabled={!!busy}
                  onClick={() => { if (confirm('Grant this customer 30 days of AlgoBot free? After it ends, the normal price is charged from their balance.')) act('approve', viewing.claimId); }}>
                  ✓ Grant free month
                </button>
              </>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
