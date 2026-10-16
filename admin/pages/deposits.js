import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function Deposits() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');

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
      <Head><title>Deposits | Bitget FX Markets Admin</title></Head>
      <div className="page-title">Deposits</div>

      {msg && <div style={{ background: msg.startsWith('Error')?'rgba(255,80,80,0.06)':'rgba(0,255,170,0.06)', border:`1px solid ${msg.startsWith('Error')?'rgba(255,80,80,0.2)':'rgba(0,255,170,0.2)'}`, borderRadius:8, padding:'.65rem 1rem', marginBottom:'1rem', fontSize:'.82rem', color: msg.startsWith('Error')?'#ff5050':'#00ffaa' }}>{msg}</div>}

      <div className="card" style={{ marginBottom:'1.5rem', background:'rgba(0,212,255,0.03)', borderColor:'rgba(0,212,255,0.12)' }}>
        <div style={{ fontSize:'.82rem', color:'rgba(255,255,255,0.6)', lineHeight:'1.6' }}>
          Verify each deposit on BscScan before approving. Click the TX hash link to confirm the transaction went to your wallet with the correct USDT amount.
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
                <tr><th>Submitted</th><th>User</th><th>Amount</th><th>Network</th><th>TX Hash</th><th>Action</th></tr>
              </thead>
              <tbody>
                {deposits.map(d => (
                  <tr key={d._id}>
                    <td className="muted" style={{ fontSize:'.75rem' }}>{new Date(d.createdAt).toLocaleString()}</td>
                    <td>
                      <div style={{ fontSize:'.8rem', fontWeight:600, wordBreak:'break-all' }}>{d.email || <span className="muted">(no email)</span>}</div>
                      <div className="mono muted" style={{ fontSize:'.68rem' }}>{d.walletAddress?.slice(0,10)}...{d.walletAddress?.slice(-4)}</div>
                    </td>
                    <td style={{ fontWeight:700, color:'#00d4ff', fontSize:'1rem' }}>${d.amountUsdt?.toFixed(2)}</td>
                    <td><span className="badge badge-yellow">{d.network}</span></td>
                    <td>
                      <a href={`https://bscscan.com/tx/${d.txHash}`} target="_blank" rel="noreferrer"
                        className="mono" style={{ fontSize:'.72rem', color:'#00d4ff' }}>
                        {d.txHash?.slice(0,14)}... ↗
                      </a>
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
    </>
  );
}
