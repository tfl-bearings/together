import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function BotClaims() {
  const [tab, setTab] = useState('pending');
  const [data, setData] = useState({ claims: [], counts: {} });
  const [loading, setLoading] = useState(true);
  const [viewing, setViewing] = useState(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);

  const load = async (status = tab) => {
    setLoading(true);
    const r = await fetch(`/api/bot-claims?status=${status}`);
    if (r.ok) setData(await r.json());
    setLoading(false);
  };
  useEffect(() => { load(tab); /* eslint-disable-next-line */ }, [tab]);

  const act = async (action, claimId, extra = {}) => {
    setBusy(claimId + action); setMsg(null);
    const r = await fetch('/api/bot-claims', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, claimId, ...extra }) });
    const d = await r.json().catch(() => ({}));
    setBusy('');
    if (action === 'view') { if (r.ok) setViewing({ ...d, claimId }); else setMsg({ ok: false, text: d.error || 'Could not open the screenshot.' }); return; }
    setMsg({ ok: r.ok, text: d.message || d.error || 'Something went wrong.' });
    if (r.ok) { setViewing(null); load(tab); }
  };

  const reject = (claimId) => {
    const reason = prompt('Why are you rejecting this claim? (the customer is not told automatically)');
    if (reason && reason.trim().length >= 3) act('reject', claimId, { reason: reason.trim() });
  };

  return (
    <>
      <Head><title>Free Month Claims | SnipeXTrade Admin</title></Head>
      <h1 className="page-title">🎟️ Free Month Claims</h1>
      <p className="muted" style={{ marginBottom: '1rem' }}>
        Past AlgoBot subscribers asking for their free month. <b>Check the evidence against your old payment records before approving.</b> Approving grants 30 days free on that account; after it ends the normal price is charged from their balance.
      </p>

      <div style={{ display: 'flex', gap: '.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        {['pending', 'approved', 'rejected'].map(s => (
          <button key={s} className={`btn btn-sm ${tab === s ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab(s)}>
            {s[0].toUpperCase() + s.slice(1)} ({data.counts?.[s] ?? 0})
          </button>
        ))}
      </div>

      {msg && <div className="card" style={{ marginBottom: '1rem', borderColor: msg.ok ? 'rgba(0,255,170,0.3)' : 'rgba(255,80,80,0.3)', color: msg.ok ? '#00ffaa' : '#ff5050' }}>{msg.text}</div>}

      <div className="card" style={{ padding: 0 }}>
        {loading ? <div className="empty-state"><div className="spinner" style={{ margin: '0 auto .75rem' }} />Loading...</div>
          : data.claims.length === 0 ? <div className="empty-state">No {tab} claims.</div> : (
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
                      <td className="muted" style={{ fontSize: '.75rem', maxWidth: 200 }}>{c.note || '—'}{c.rejectionReason ? <div style={{ color: '#ff5050' }}>Rejected: {c.rejectionReason}</div> : null}{c.grantedUntil ? <div style={{ color: '#00ffaa' }}>Free until {new Date(c.grantedUntil).toLocaleDateString()}</div> : null}</td>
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
              <button className="btn btn-danger" disabled={!!busy} onClick={() => reject(viewing.claimId)}>✕ Reject</button>
              <button className="btn btn-success" disabled={!!busy}
                onClick={() => { if (confirm('Grant this customer 30 days of AlgoBot free? After it ends, the normal price is charged from their balance.')) act('approve', viewing.claimId); }}>
                ✓ Grant free month
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
