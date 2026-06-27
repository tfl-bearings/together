import { useState, useEffect, useCallback } from 'react';
import Head from 'next/head';

export default function Users() {
  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [actionMsg, setActionMsg] = useState('');
  const [adjustAmt, setAdjustAmt] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [notifMsg, setNotifMsg] = useState('');
  const [actionLoading, setActionLoading] = useState('');

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    const res = await fetch(`/api/users?search=${search}`);
    const d = await res.json();
    setUsers(d.users || []);
    setTotal(d.total || 0);
    setLoading(false);
  }, [search]);

  useEffect(() => { fetchUsers(); }, [fetchUsers]);

  const doAction = async (action, walletAddress, extra = {}) => {
    setActionLoading(action);
    const res = await fetch('/api/users', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, walletAddress, ...extra }),
    });
    const d = await res.json();
    setActionMsg(d.success ? `✓ ${action.replace(/_/g,' ')} completed` : `Error: ${d.error}`);
    setActionLoading('');
    fetchUsers();
    if (selected?.walletAddress === walletAddress) {
      const updatedUser = users.find(u => u.walletAddress === walletAddress);
      if (updatedUser) setSelected({ ...updatedUser, ...extra });
    }
    setTimeout(() => setActionMsg(''), 4000);
  };

  return (
    <>
      <Head><title>Users | SnipeXTrade Admin</title></Head>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'1.5rem', flexWrap:'wrap', gap:'1rem' }}>
        <div className="page-title" style={{ marginBottom:0 }}>Users <span style={{ color:'rgba(255,255,255,0.3)', fontSize:'1rem', fontWeight:400 }}>({total})</span></div>
        <input className="input" placeholder="Search wallet address..." value={search} onChange={e => setSearch(e.target.value)} style={{ width:300 }} />
      </div>

      {actionMsg && (
        <div style={{ background: actionMsg.startsWith('Error') ? 'rgba(255,80,80,0.06)' : 'rgba(0,255,170,0.06)', border:`1px solid ${actionMsg.startsWith('Error') ? 'rgba(255,80,80,0.2)' : 'rgba(0,255,170,0.2)'}`, borderRadius:8, padding:'.65rem 1rem', marginBottom:'1rem', fontSize:'.82rem', color: actionMsg.startsWith('Error') ? '#ff5050' : '#00ffaa' }}>
          {actionMsg}
        </div>
      )}

      <div style={{ display: selected ? 'grid' : 'block', gridTemplateColumns:'1fr 340px', gap:'1.5rem', alignItems:'start' }}>

        {/* Users table */}
        <div className="card" style={{ padding:0 }}>
          {loading ? <div className="empty-state"><div className="spinner" style={{ margin:'0 auto .75rem' }} />Loading...</div> :
          users.length === 0 ? <div className="empty-state">No users found</div> : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Wallet</th><th>Balance</th><th>Open Trades</th><th>KYC</th><th>Status</th><th>Joined</th><th></th></tr>
                </thead>
                <tbody>
                  {users.map(u => (
                    <tr key={u._id} style={{ cursor:'pointer', background: selected?._id === u._id ? 'rgba(0,255,170,0.03)' : '' }} onClick={() => setSelected(u)}>
                      <td className="mono" style={{ fontSize:'.75rem' }}>{u.walletAddress?.slice(0,10)}...{u.walletAddress?.slice(-6)}</td>
                      <td style={{ fontWeight:700, color:'#00ffaa' }}>${(u.balanceUsdt||0).toFixed(2)}</td>
                      <td><span className="badge badge-blue">{u.openTrades||0}</span></td>
                      <td><span className={`badge ${u.kycStatus==='approved'?'badge-green':u.kycStatus==='rejected'?'badge-red':u.kycStatus==='pending'?'badge-blue':'badge-gray'}`}>{u.kycStatus||'none'}</span></td>
                      <td><span className={`badge ${u.frozen?'badge-red':'badge-green'}`}>{u.frozen?'Frozen':'Active'}</span></td>
                      <td className="muted" style={{ fontSize:'.75rem' }}>{new Date(u.createdAt).toLocaleDateString()}</td>
                      <td><button className="btn btn-secondary btn-sm" onClick={e => { e.stopPropagation(); setSelected(u); }}>Manage →</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* User detail panel */}
        {selected && (
          <div style={{ position:'sticky', top:'1rem' }}>
            <div className="card">
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'1rem', paddingBottom:'1rem', borderBottom:'1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ fontWeight:700, fontSize:'.9rem' }}>User Details</div>
                <button className="btn btn-secondary btn-sm" onClick={() => setSelected(null)}>✕</button>
              </div>

              <div style={{ fontSize:'.75rem', fontFamily:'monospace', color:'rgba(255,255,255,0.5)', wordBreak:'break-all', marginBottom:'1rem', background:'rgba(255,255,255,0.03)', borderRadius:6, padding:'.5rem .7rem' }}>
                {selected.walletAddress}
              </div>

              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'.75rem', marginBottom:'1rem' }}>
                <div><div className="stat-label">Balance</div><div style={{ fontWeight:700, color:'#00ffaa' }}>${(selected.balanceUsdt||0).toFixed(2)}</div></div>
                <div><div className="stat-label">KYC</div><span className={`badge ${selected.kycStatus==='approved'?'badge-green':selected.kycStatus==='rejected'?'badge-red':'badge-yellow'}`}>{selected.kycStatus||'none'}</span></div>
                <div><div className="stat-label">Trading</div><span className={`badge ${selected.tradingFrozen?'badge-red':'badge-green'}`}>{selected.tradingFrozen?'Frozen':'Active'}</span></div>
                <div><div className="stat-label">Withdrawal</div><span className={`badge ${selected.withdrawalFrozen?'badge-red':'badge-green'}`}>{selected.withdrawalFrozen?'Frozen':'Active'}</span></div>
              </div>

              <div style={{ display:'flex', flexDirection:'column', gap:'.5rem', marginBottom:'1rem' }}>
                {/* Freeze/Unfreeze */}
                {selected.frozen ? (
                  <button className="btn btn-success" style={{ justifyContent:'center' }} onClick={() => doAction('unfreeze_account', selected.walletAddress)} disabled={actionLoading==='unfreeze_account'}>
                    🔓 Unfreeze Account
                  </button>
                ) : (
                  <button className="btn btn-danger" style={{ justifyContent:'center' }} onClick={() => { if(confirm('Freeze this account?')) doAction('freeze_account', selected.walletAddress); }} disabled={actionLoading==='freeze_account'}>
                    🔒 Freeze Account
                  </button>
                )}
                {!selected.tradingFrozen && (
                  <button className="btn btn-warning" style={{ justifyContent:'center' }} onClick={() => doAction('freeze_trading', selected.walletAddress)}>
                    ⏸ Freeze Trading Only
                  </button>
                )}
                {!selected.withdrawalFrozen && (
                  <button className="btn btn-warning" style={{ justifyContent:'center' }} onClick={() => doAction('freeze_withdrawal', selected.walletAddress)}>
                    ⏸ Freeze Withdrawals Only
                  </button>
                )}
                <button className="btn btn-danger" style={{ justifyContent:'center' }} onClick={() => { if(confirm('Force close ALL open trades for this user at entry price?')) doAction('force_close_all_trades', selected.walletAddress); }}>
                  ✕ Force Close All Trades
                </button>
              </div>

              {/* KYC controls */}
              <div style={{ marginBottom:'1rem', paddingTop:'.75rem', borderTop:'1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ fontSize:'.72rem', fontWeight:700, color:'rgba(255,255,255,0.3)', marginBottom:'.5rem' }}>KYC</div>
                <div style={{ display:'flex', gap:'.4rem' }}>
                  <button className="btn btn-success btn-sm" onClick={() => doAction('approve_kyc', selected.walletAddress)} style={{ flex:1, justifyContent:'center' }}>✓ Approve</button>
                  <button className="btn btn-danger btn-sm" onClick={() => doAction('reject_kyc', selected.walletAddress)} style={{ flex:1, justifyContent:'center' }}>✕ Reject</button>
                </div>
              </div>

              {/* Balance adjustment */}
              <div style={{ marginBottom:'1rem', paddingTop:'.75rem', borderTop:'1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ fontSize:'.72rem', fontWeight:700, color:'rgba(255,255,255,0.3)', marginBottom:'.5rem' }}>ADJUST BALANCE</div>
                <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.4)', marginBottom:'.35rem' }}>Amount (use negative to deduct)</div>
                <input className="input" type="number" placeholder="e.g. 100 or -50" value={adjustAmt} onChange={e => setAdjustAmt(e.target.value)} style={{ marginBottom:'.4rem' }} />
                <input className="input" placeholder="Reason (required)" value={adjustReason} onChange={e => setAdjustReason(e.target.value)} style={{ marginBottom:'.4rem' }} />
                <button className="btn btn-primary" style={{ width:'100%', justifyContent:'center' }}
                  onClick={() => { if(!adjustAmt||!adjustReason){alert('Amount and reason required');return;} if(confirm(`Adjust balance by $${adjustAmt}?`)) doAction('adjust_balance', selected.walletAddress, { amount: parseFloat(adjustAmt), reason: adjustReason }); setAdjustAmt(''); setAdjustReason(''); }}>
                  Apply Adjustment
                </button>
              </div>

              {/* Send notification */}
              <div style={{ paddingTop:'.75rem', borderTop:'1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ fontSize:'.72rem', fontWeight:700, color:'rgba(255,255,255,0.3)', marginBottom:'.5rem' }}>SEND NOTIFICATION</div>
                <textarea className="input" rows={3} style={{ resize:'vertical', marginBottom:'.4rem' }} placeholder="Message to user..." value={notifMsg} onChange={e => setNotifMsg(e.target.value)} />
                <button className="btn btn-secondary" style={{ width:'100%', justifyContent:'center' }}
                  onClick={() => { if(!notifMsg){alert('Enter a message');return;} doAction('send_notification', selected.walletAddress, { message: notifMsg }); setNotifMsg(''); }}>
                  📨 Send
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
