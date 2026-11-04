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
  const [showAddUser, setShowAddUser] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newBalance, setNewBalance] = useState('');
  const [creating, setCreating] = useState(false);
  const [createdAccount, setCreatedAccount] = useState(null); // { email, password, walletAddress } — shown once
  const [createError, setCreateError] = useState('');
  const [resetLink, setResetLink] = useState(null); // { walletAddress, email, url, expiresAt } — shown once
  const [resetBusy, setResetBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  // A new user selected: never leave another customer's link on screen.
  useEffect(() => { setResetLink(null); setCopied(false); }, [selected?.walletAddress]);

  const createResetLink = async (u) => {
    if (!confirm(`Create a password reset link for ${u.email}?\n\nOnly send it to that email address, after the request came from it. Any older link for this account stops working.`)) return;
    setResetBusy(true); setCopied(false);
    try {
      const res = await fetch('/api/users', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create_password_reset', walletAddress: u.walletAddress }),
      });
      const d = await res.json();
      if (d.success) setResetLink({ walletAddress: u.walletAddress, email: d.email, url: d.url, expiresAt: d.expiresAt });
      else setActionMsg(`Error: ${d.error}`);
    } catch (_) { setActionMsg('Error: network error'); }
    setResetBusy(false);
  };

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

  const createUser = async () => {
    setCreateError('');
    if (!newEmail.trim()) { setCreateError('Email required.'); return; }
    setCreating(true);
    const res = await fetch('/api/create-user', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: newEmail.trim(), password: newPassword.trim() || undefined, initialBalance: newBalance ? parseFloat(newBalance) : undefined }),
    });
    const d = await res.json();
    if (d.success) {
      setCreatedAccount(d);
      setNewEmail(''); setNewPassword(''); setNewBalance('');
      fetchUsers();
    } else {
      setCreateError(d.error || 'Could not create account.');
    }
    setCreating(false);
  };

  const randomPassword = () => {
    setNewPassword(Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 8));
  };

  return (
    <>
      <Head><title>Users | Bitway FX Markets Admin</title></Head>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'1.5rem', flexWrap:'wrap', gap:'1rem' }}>
        <div className="page-title" style={{ marginBottom:0 }}>Users <span style={{ color:'rgba(255,255,255,0.3)', fontSize:'1rem', fontWeight:400 }}>({total})</span></div>
        <div style={{ display:'flex', gap:'.75rem' }}>
          <input className="input" placeholder="Search wallet address..." value={search} onChange={e => setSearch(e.target.value)} style={{ width:260 }} />
          <button className="btn btn-primary" onClick={() => { setShowAddUser(true); setCreatedAccount(null); setCreateError(''); }}>+ Add User</button>
        </div>
      </div>

      {actionMsg && (
        <div style={{ background: actionMsg.startsWith('Error') ? 'rgba(255,80,80,0.06)' : 'rgba(0,212,170,0.06)', border:`1px solid ${actionMsg.startsWith('Error') ? 'rgba(255,80,80,0.2)' : 'rgba(0,212,170,0.2)'}`, borderRadius:8, padding:'.65rem 1rem', marginBottom:'1rem', fontSize:'.82rem', color: actionMsg.startsWith('Error') ? '#ff5050' : '#00D4AA' }}>
          {actionMsg}
        </div>
      )}

      <div className={selected ? 'md-split' : ''}>

        {/* Users table */}
        <div className="card" style={{ padding:0 }}>
          {loading ? <div className="empty-state"><div className="spinner" style={{ margin:'0 auto .75rem' }} />Loading...</div> :
          users.length === 0 ? <div className="empty-state">No users found</div> : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>User</th><th>Balance</th><th>Open Trades</th><th>KYC</th><th>Status</th><th>Joined</th><th></th></tr>
                </thead>
                <tbody>
                  {users.map(u => (
                    <tr key={u._id} style={{ cursor:'pointer', background: selected?._id === u._id ? 'rgba(0,212,170,0.03)' : '' }} onClick={() => setSelected(u)}>
                      <td>
                        <div style={{ fontSize:'.82rem', fontWeight:600, wordBreak:'break-all' }}>{u.email || <span className="muted">(no email)</span>}</div>
                        <div className="mono muted" style={{ fontSize:'.68rem' }}>{u.walletAddress?.slice(0,10)}...{u.walletAddress?.slice(-6)}</div>
                      </td>
                      <td style={{ fontWeight:700, color:'#00D4AA' }}>${(u.balanceUsdt||0).toFixed(2)}</td>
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

              <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(150px, 1fr))', gap:'.75rem', marginBottom:'1rem' }}>
                <div><div className="stat-label">Balance</div><div style={{ fontWeight:700, color:'#00D4AA' }}>${(selected.balanceUsdt||0).toFixed(2)}</div></div>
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
                {selected.aiSubscriptionActive && (
                  <button className="btn btn-danger" style={{ justifyContent:'center' }}
                    onClick={() => { if (confirm('Revoke AlgoBot access for this user immediately? This stops the bot and ends their subscription now, regardless of time remaining.')) doAction('revoke_algobot', selected.walletAddress); }}
                    disabled={actionLoading === 'revoke_algobot'}>
                    🛑 Revoke AlgoBot Access
                  </button>
                )}
              </div>

              {/* KYC controls */}
              <div style={{ marginBottom:'1rem', paddingTop:'.75rem', borderTop:'1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ fontSize:'.72rem', fontWeight:700, color:'rgba(255,255,255,0.3)', marginBottom:'.5rem' }}>KYC</div>
                <div style={{ display:'flex', gap:'.4rem' }}>
                  <button className="btn btn-success btn-sm" onClick={() => doAction('approve_kyc', selected.walletAddress)} style={{ flex:1, justifyContent:'center' }}>✓ Approve</button>
                  <button className="btn btn-danger btn-sm" onClick={() => doAction('reject_kyc', selected.walletAddress)} style={{ flex:1, justifyContent:'center' }}>✕ Reject</button>
                </div>
              </div>

              {/* Password reset link (email accounts only) */}
              {selected.email && (
                <div style={{ marginBottom:'1rem', paddingTop:'.75rem', borderTop:'1px solid rgba(255,255,255,0.06)' }}>
                  <div style={{ fontSize:'.72rem', fontWeight:700, color:'rgba(255,255,255,0.3)', marginBottom:'.5rem' }}>PASSWORD RESET</div>
                  {resetLink?.walletAddress === selected.walletAddress ? (
                    <div style={{ background:'rgba(0,212,170,0.06)', border:'1px solid rgba(0,212,170,0.2)', borderRadius:8, padding:'.75rem' }}>
                      <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.55)', marginBottom:'.5rem', lineHeight:1.5 }}>
                        Send this link only to <strong style={{ color:'#fff' }}>{resetLink.email}</strong>. It works once, until {new Date(resetLink.expiresAt).toLocaleString()}. It won&apos;t be shown again.
                      </div>
                      <input className="input" readOnly value={resetLink.url} onFocus={e => e.target.select()} style={{ fontFamily:'monospace', fontSize:'.72rem', marginBottom:'.4rem' }} />
                      <button className="btn btn-secondary btn-sm" style={{ width:'100%', justifyContent:'center' }}
                        onClick={() => { navigator.clipboard?.writeText(resetLink.url).then(() => setCopied(true)).catch(() => {}); }}>
                        {copied ? '✓ Copied' : 'Copy link'}
                      </button>
                    </div>
                  ) : (
                    <button className="btn btn-secondary" style={{ width:'100%', justifyContent:'center' }} disabled={resetBusy} onClick={() => createResetLink(selected)}>
                      {resetBusy ? 'Creating…' : '🔑 Create password reset link'}
                    </button>
                  )}
                </div>
              )}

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

      {/* Add User modal — for onboarding IBs directly from admin */}
      {showAddUser && (
        <div className="modal-overlay" onClick={() => setShowAddUser(false)}>
          <div className="modal" style={{ maxWidth: 440 }} onClick={e => e.stopPropagation()}>
            <div className="modal-hd">
              <div className="modal-title">Add User</div>
              <div className="modal-sub">Creates a real account — same as if they'd signed up themselves.</div>
            </div>
            <div className="modal-body">
              {createdAccount ? (
                <>
                  <div style={{ background:'rgba(0,212,170,0.06)', border:'1px solid rgba(0,212,170,0.2)', borderRadius:8, padding:'1rem', marginBottom:'1rem' }}>
                    <div style={{ fontSize:'.78rem', color:'rgba(255,255,255,0.5)', marginBottom:'.75rem' }}>
                      ✓ Account created. Share these with them now — the password won't be shown again.
                    </div>
                    <div style={{ fontFamily:'monospace', fontSize:'.85rem', marginBottom:'.5rem' }}>
                      <div style={{ color:'rgba(255,255,255,0.4)', fontSize:'.7rem' }}>EMAIL</div>
                      {createdAccount.email}
                    </div>
                    <div style={{ fontFamily:'monospace', fontSize:'.85rem' }}>
                      <div style={{ color:'rgba(255,255,255,0.4)', fontSize:'.7rem' }}>PASSWORD</div>
                      {createdAccount.password}
                    </div>
                  </div>
                  <button className="btn btn-secondary" style={{ width:'100%', justifyContent:'center' }} onClick={() => { setShowAddUser(false); setCreatedAccount(null); }}>Done</button>
                </>
              ) : (
                <>
                  <div style={{ marginBottom:'.75rem' }}>
                    <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.4)', marginBottom:'.3rem' }}>Email</div>
                    <input className="input" type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)} placeholder="ib@example.com" />
                  </div>
                  <div style={{ marginBottom:'.75rem' }}>
                    <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.4)', marginBottom:'.3rem' }}>Password (leave blank to auto-generate)</div>
                    <div style={{ display:'flex', gap:'.5rem' }}>
                      <input className="input" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="Min 8 characters" />
                      <button className="btn btn-secondary" onClick={randomPassword} type="button">Generate</button>
                    </div>
                  </div>
                  <div style={{ marginBottom:'1rem' }}>
                    <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.4)', marginBottom:'.3rem' }}>Starting balance (USDT, optional)</div>
                    <input className="input" type="number" value={newBalance} onChange={e => setNewBalance(e.target.value)} placeholder="0" />
                  </div>
                  {createError && <div style={{ color:'#ff5050', fontSize:'.8rem', marginBottom:'.75rem' }}>⚠ {createError}</div>}
                  <button className="btn btn-primary" style={{ width:'100%', justifyContent:'center' }} disabled={creating} onClick={createUser}>
                    {creating ? 'Creating...' : 'Create Account'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
