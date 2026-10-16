import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function Withdrawals() {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('pending');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');

  const fetchData = async () => {
    setLoading(true);
    const res = await fetch('/api/overview');
    if (res.ok) setData(await res.json());
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  const complete = async (withdrawalId, walletAddress, amount, destAddr) => {
    if (!confirm(`Mark $${amount} USDT withdrawal as completed?\n\nSend to: ${destAddr}\n\nOnly click after you have sent the USDT.`)) return;
    const res = await fetch('/api/users', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action:'complete_withdrawal', walletAddress, withdrawalId }) });
    const d = await res.json();
    setMsg(d.success ? '✓ Marked as completed' : `Error: ${d.error}`);
    fetchData();
    setTimeout(() => setMsg(''), 4000);
  };

  const reject = async (withdrawalId, walletAddress, amount) => {
    if (!confirm(`Reject withdrawal of $${amount} USDT?\nFunds will be refunded to user balance.`)) return;
    const res = await fetch('/api/users', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action:'reject_withdrawal', walletAddress, withdrawalId }) });
    const d = await res.json();
    setMsg(d.success ? '✓ Rejected and refunded to user' : `Error: ${d.error}`);
    fetchData();
    setTimeout(() => setMsg(''), 4000);
  };

  const withdrawals = data?.pendingWithdrawals || [];

  return (
    <>
      <Head><title>Withdrawals | Bitget FX Markets Admin</title></Head>
      <div className="page-title">Withdrawals</div>

      {msg && <div style={{ background: msg.startsWith('Error')?'rgba(255,80,80,0.06)':'rgba(0,255,170,0.06)', border:`1px solid ${msg.startsWith('Error')?'rgba(255,80,80,0.2)':'rgba(0,255,170,0.2)'}`, borderRadius:8, padding:'.65rem 1rem', marginBottom:'1rem', fontSize:'.82rem', color: msg.startsWith('Error')?'#ff5050':'#00ffaa' }}>{msg}</div>}

      {/* Instructions card */}
      <div className="card" style={{ marginBottom:'1.5rem', background:'rgba(255,170,0,0.04)', borderColor:'rgba(255,170,0,0.15)' }}>
        <div style={{ fontWeight:700, color:'#ffaa00', marginBottom:'.5rem' }}>⚠ Manual Process Required</div>
        <div style={{ fontSize:'.82rem', color:'rgba(255,255,255,0.6)', lineHeight:'1.6' }}>
          When you see a pending withdrawal: <strong style={{ color:'#fff' }}>1)</strong> Send the exact USDT amount to the destination address from your BSC wallet. <strong style={{ color:'#fff' }}>2)</strong> Click "Mark Complete" to update the user's status. The user's balance has already been deducted.
        </div>
      </div>

      <div className="card" style={{ padding:0 }}>
        {loading ? <div className="empty-state"><div className="spinner" style={{ margin:'0 auto .75rem' }} />Loading...</div> :
        withdrawals.length === 0 ? (
          <div className="empty-state">
            <div style={{ fontSize:'2rem', marginBottom:'.5rem' }}>✓</div>
            No pending withdrawals
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Requested</th><th>User</th><th>Amount</th><th>Fee</th><th>Send To</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {withdrawals.map(w => (
                  <tr key={w._id}>
                    <td className="muted" style={{ fontSize:'.75rem' }}>{new Date(w.createdAt).toLocaleString()}</td>
                    <td>
                      <div style={{ fontSize:'.8rem', fontWeight:600, wordBreak:'break-all' }}>{w.email || <span className="muted">(no email)</span>}</div>
                      <div className="mono muted" style={{ fontSize:'.68rem' }}>{w.walletAddress?.slice(0,10)}...{w.walletAddress?.slice(-4)}</div>
                    </td>
                    <td style={{ fontWeight:700, color:'#ffaa00', fontSize:'1rem' }}>${w.amountUsdt?.toFixed(2)}</td>
                    <td className="muted">${w.feeUsdt?.toFixed(2)}</td>
                    <td>
                      <div className="mono" style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.7)', marginBottom:'.2rem', wordBreak:'break-all' }}>{w.destinationAddress}</div>
                      <a href={`https://bscscan.com/address/${w.destinationAddress}`} target="_blank" rel="noreferrer" style={{ fontSize:'.68rem', color:'#00d4ff' }}>View on BscScan ↗</a>
                    </td>
                    <td>
                      <div style={{ display:'flex', gap:'.4rem' }}>
                        <button className="btn btn-success btn-sm" onClick={() => complete(w._id, w.walletAddress, w.amountUsdt, w.destinationAddress)}>✓ Sent</button>
                        <button className="btn btn-danger btn-sm" onClick={() => reject(w._id, w.walletAddress, w.amountUsdt)}>✕ Reject</button>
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
