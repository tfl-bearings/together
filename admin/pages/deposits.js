import { useState, useEffect } from 'react';
import Head from 'next/head';

// Explorer link for a deposit's tx hash, by the network it was sent on.
const txUrl = d => d.network === 'TRON (TRC-20)' ? `https://tronscan.org/#/transaction/${d.txHash}` : `https://bscscan.com/tx/${d.txHash}`;

export default function Deposits() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [shot, setShot] = useState(null);   // { deposit, src, error }

  const viewScreenshot = async (d) => {
    setShot({ deposit: d, src: '', error: '' });
    try {
      const res = await fetch(`/api/deposit-screenshot?id=${d._id}`);
      const j = await res.json();
      setShot(s => s && s.deposit._id === d._id ? { ...s, src: res.ok ? j.screenshot : '', error: res.ok ? '' : (j.error || 'Could not load the screenshot.') } : s);
    } catch (_) {
      setShot(s => s && { ...s, error: 'Network error.' });
    }
  };

  const fetchData = async () => {
    setLoading(true);
    const res = await fetch('/api/overview');
    if (res.ok) setData(await res.json());
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  const approve = async (depositId, walletAddress, amount) => {
    if (!confirm(`Approve deposit of $${amount} USDT and credit user balance?`)) return;
    const res = await fetch('/api/users', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action:'approve_deposit', walletAddress, depositId }) });
    const d = await res.json();
    setMsg(d.success ? `✓ $${amount} credited to user` : `Error: ${d.error}`);
    fetchData();
    setTimeout(() => setMsg(''), 4000);
  };

  const reject = async (depositId, walletAddress, amount) => {
    const reason = prompt(`Decline this $${amount} USDT deposit. Reason (shown in admin logs, optional):`);
    if (reason === null) return; // cancelled
    const res = await fetch('/api/users', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action:'reject_deposit', walletAddress, depositId, reason }) });
    const d = await res.json();
    setMsg(d.success ? `Deposit declined — no funds credited` : `Error: ${d.error}`);
    fetchData();
    setTimeout(() => setMsg(''), 4000);
  };

  const deposits = data?.pendingDeposits || [];

  return (
    <>
      <Head><title>Deposits | Bitway FX Markets Admin</title></Head>
      <div className="page-title">Deposits</div>

      {msg && <div style={{ background: msg.startsWith('Error')?'rgba(255,80,80,0.06)':'rgba(0,212,170,0.06)', border:`1px solid ${msg.startsWith('Error')?'rgba(255,80,80,0.2)':'rgba(0,212,170,0.2)'}`, borderRadius:8, padding:'.65rem 1rem', marginBottom:'1rem', fontSize:'.82rem', color: msg.startsWith('Error')?'#ff5050':'#00D4AA' }}>{msg}</div>}

      <div className="card" style={{ marginBottom:'1.5rem', background:'rgba(0,212,255,0.03)', borderColor:'rgba(0,212,255,0.12)' }}>
        <div style={{ fontSize:'.82rem', color:'rgba(255,255,255,0.6)', lineHeight:'1.6' }}>
          Verify each deposit before approving. With a TX hash, open it on the explorer and confirm the USDT went to your deposit wallet with the right amount.
          Without a hash, open the customer's screenshot and find the matching incoming USDT in your deposit wallet before crediting. The screenshot alone is not proof the money arrived.
        </div>
      </div>

      <div className="card" style={{ padding:0 }}>
        {loading ? <div className="empty-state"><div className="spinner" style={{ margin:'0 auto .75rem' }} />Loading...</div> :
        deposits.length === 0 ? (
          <div className="empty-state">
            <div style={{ fontSize:'2rem', marginBottom:'.5rem' }}>✓</div>
            No pending deposits
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Submitted</th><th>User</th><th>Amount</th><th>Network</th><th>Proof</th><th>Action</th></tr>
              </thead>
              <tbody>
                {deposits.map(d => (
                  <tr key={d._id}>
                    <td className="muted" style={{ fontSize:'.75rem' }}>{new Date(d.createdAt).toLocaleString()}</td>
                    <td>
                      <div style={{ fontSize:'.8rem', fontWeight:600, wordBreak:'break-all' }}>{d.email || <span className="muted">(no email)</span>}</div>
                      <div className="mono muted" style={{ fontSize:'.68rem' }}>{d.walletAddress?.slice(0,10)}...{d.walletAddress?.slice(-4)}</div>
                    </td>
                    <td style={{ fontWeight:700, color:'#00C8E6', fontSize:'1rem' }}>${d.amountUsdt?.toFixed(2)}</td>
                    <td><span className="badge badge-yellow">{d.network}</span></td>
                    <td>
                      {d.txHash ? (
                        <a href={txUrl(d)} target="_blank" rel="noreferrer" className="mono" style={{ fontSize:'.72rem', color:'#00C8E6' }}>
                          {d.txHash.slice(0,14)}... ↗
                        </a>
                      ) : (
                        <div style={{ fontSize:'.72rem', color:'#FFB547', fontWeight:600 }}>No TX hash</div>
                      )}
                      {d.hasScreenshot && (
                        <button className="btn btn-sm" style={{ marginTop:'.35rem', display:'block' }} onClick={() => viewScreenshot(d)}>🖼 View screenshot</button>
                      )}
                      {d.verificationReason && <div className="muted" style={{ fontSize:'.68rem', marginTop:'.3rem', maxWidth:240 }}>{d.verificationReason}</div>}
                    </td>
                    <td>
                      <div style={{ display:'flex', gap:'.4rem' }}>
                        <button className="btn btn-success btn-sm" onClick={() => approve(d._id, d.walletAddress, d.amountUsdt)}>
                          ✓ Approve & Credit
                        </button>
                        <button className="btn btn-danger btn-sm" onClick={() => reject(d._id, d.walletAddress, d.amountUsdt)}>
                          ✕ Decline
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {shot && (
        <div onClick={() => setShot(null)} style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.75)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center', padding:'1rem' }}>
          <div onClick={e => e.stopPropagation()} className="card" style={{ maxWidth:720, width:'100%', maxHeight:'92vh', overflow:'auto' }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:'1rem', marginBottom:'.75rem' }}>
              <div style={{ fontSize:'.85rem' }}>
                <strong>${shot.deposit.amountUsdt?.toFixed(2)} USDT</strong> · {shot.deposit.network} · {shot.deposit.email || shot.deposit.walletAddress}
              </div>
              <button className="btn btn-sm" onClick={() => setShot(null)}>Close</button>
            </div>
            {shot.error ? <div style={{ color:'#ff5050', fontSize:'.85rem' }}>{shot.error}</div>
              : shot.src ? <img src={shot.src} alt="Payment screenshot sent by the customer" style={{ width:'100%', borderRadius:8 }} />
              : <div className="empty-state"><div className="spinner" style={{ margin:'0 auto .75rem' }} />Loading screenshot...</div>}
          </div>
        </div>
      )}
    </>
  );
}
