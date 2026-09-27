import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function Overview() {
  const [data, setData] = useState(null);
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [freezeInput, setFreezeInput] = useState('');
  const [exchangeStatus, setExchangeStatus] = useState(null);

  const fetchData = async () => {
    const [d, s, ex] = await Promise.all([
      fetch('/api/overview').then(r => r.ok ? r.json() : null),
      fetch('/api/settings').then(r => r.ok ? r.json() : {}),
      fetch('/api/exchange-status').then(r => r.ok ? r.json() : null),
    ]);
    if (d) setData(d);
    setSettings(s || {});
    setExchangeStatus(ex);
    setLoading(false);
  };

  useEffect(() => { fetchData(); const i = setInterval(fetchData, 30000); return () => clearInterval(i); }, []);

  const toggleSetting = async (key, value) => {
    setBusy(key);
    const res = await fetch('/api/settings', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ key, value }) });
    const d = await res.json();
    setActionMsg(d.success ? `✓ ${key.replace(/_/g,' ')} updated` : `Error: ${d.error}`);
    await fetchData();
    setBusy('');
    setTimeout(() => setActionMsg(''), 3000);
  };

  const quickFreeze = async (freeze) => {
    if (!freezeInput.trim()) return;
    setBusy('freeze');
    const res = await fetch('/api/users', { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ action: freeze ? 'freeze_account' : 'unfreeze_account', walletAddress: freezeInput.trim() }) });
    const d = await res.json();
    setActionMsg(d.success ? `✓ Account ${freeze ? 'frozen' : 'unfrozen'}` : `Error: ${d.error}`);
    setBusy('');
    setTimeout(() => setActionMsg(''), 4000);
  };

  const quickBan = async (ban) => {
    if (!freezeInput.trim()) return;
    if (ban) {
      const reason = prompt('Reason for ban (visible in admin logs):');
      if (reason === null) return; // cancelled
      setBusy('ban');
      const res = await fetch('/api/users', { method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ action: 'ban_user', walletAddress: freezeInput.trim(), reason }) });
      const d = await res.json();
      setActionMsg(d.success ? `✓ Account banned` : `Error: ${d.error}`);
    } else {
      setBusy('ban');
      const res = await fetch('/api/users', { method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ action: 'unban_user', walletAddress: freezeInput.trim() }) });
      const d = await res.json();
      setActionMsg(d.success ? `✓ Account unbanned` : `Error: ${d.error}`);
    }
    setBusy('');
    setTimeout(() => setActionMsg(''), 4000);
  };

  const approveDeposit = async (depositId, walletAddress) => {
    const res = await fetch('/api/users', { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ action:'approve_deposit', walletAddress, depositId }) });
    const d = await res.json();
    setActionMsg(d.success ? '✓ Deposit approved and balance credited' : `Error: ${d.error}`);
    fetchData();
    setTimeout(() => setActionMsg(''), 4000);
  };

  const completeWithdrawal = async (withdrawalId, walletAddress) => {
    const res = await fetch('/api/users', { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ action:'complete_withdrawal', walletAddress, withdrawalId }) });
    const d = await res.json();
    setActionMsg(d.success ? '✓ Withdrawal marked as completed' : `Error: ${d.error}`);
    fetchData();
    setTimeout(() => setActionMsg(''), 4000);
  };

  const rejectWithdrawal = async (withdrawalId, walletAddress) => {
    if (!confirm('Reject this withdrawal and refund user?')) return;
    const res = await fetch('/api/users', { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ action:'reject_withdrawal', walletAddress, withdrawalId }) });
    const d = await res.json();
    setActionMsg(d.success ? '✓ Withdrawal rejected and refunded' : `Error: ${d.error}`);
    fetchData();
    setTimeout(() => setActionMsg(''), 4000);
  };

  const buffer = (data?.totalUserBalances || 0) - (data?.totalExposure || 0);
  const bufferPct = data?.totalUserBalances > 0 ? (buffer / data.totalUserBalances) * 100 : 100;

  return (
    <>
      <Head><title>Overview | SnipeXTrade Admin</title></Head>
      <div className="page-title">Overview</div>

      {actionMsg && (
        <div style={{ background: actionMsg.startsWith('Error') ? 'rgba(255,80,80,0.06)' : 'rgba(0,255,170,0.06)', border:`1px solid ${actionMsg.startsWith('Error') ? 'rgba(255,80,80,0.2)' : 'rgba(0,255,170,0.2)'}`, borderRadius:8, padding:'.65rem 1rem', marginBottom:'1rem', fontSize:'.82rem', color: actionMsg.startsWith('Error') ? '#ff5050' : '#00ffaa' }}>
          {actionMsg}
        </div>
      )}

      {/* Binance account balance vs. what AlgoBot could actually need — this is
          the custody gap: user deposits sit in your BSC wallet, but bot trades
          execute on Binance, which needs its own separately-funded balance. */}
      {exchangeStatus?.configured === false ? (
        <div className="card" style={{ marginBottom:'1.5rem', border:'1px solid rgba(255,170,0,0.3)', background:'rgba(255,170,0,0.03)' }}>
          <div style={{ fontWeight:700, color:'#ffaa00' }}>⚠ Binance API not configured on this project</div>
          <div style={{ fontSize:'.8rem', color:'rgba(255,255,255,0.5)', marginTop:'.3rem' }}>
            Set EXCHANGE_API_KEY and EXCHANGE_API_SECRET here too (same values as the otc project) to see real balance vs. bot exposure.
          </div>
        </div>
      ) : exchangeStatus?.error ? (
        <div className="card" style={{ marginBottom:'1.5rem', border:'1px solid rgba(255,80,80,0.3)', background:'rgba(255,80,80,0.03)' }}>
          <div style={{ fontWeight:700, color:'#ff5050' }}>⚠ Could not check Binance balance</div>
          <div style={{ fontSize:'.8rem', color:'rgba(255,255,255,0.5)', marginTop:'.3rem' }}>{exchangeStatus.error}</div>
        </div>
      ) : exchangeStatus?.configured && (
        <div className="card" style={{ marginBottom:'1.5rem', border: exchangeStatus.sufficient ? '1px solid rgba(0,255,170,0.25)' : '1px solid rgba(255,80,80,0.4)', background: exchangeStatus.sufficient ? 'rgba(0,255,170,0.03)' : 'rgba(255,80,80,0.05)' }}>
          <div style={{ fontWeight:700, marginBottom:'.5rem', color: exchangeStatus.sufficient ? '#00ffaa' : '#ff5050' }}>
            {exchangeStatus.sufficient ? '✓ Binance balance covers current bot exposure' : '⚠ Binance balance is BELOW current bot exposure — orders may fail'}
          </div>
          <div style={{ display:'flex', gap:'2rem', fontSize:'.85rem' }}>
            <div><span style={{ color:'rgba(255,255,255,0.4)' }}>Real Binance USDT:</span> <strong className="mono">${exchangeStatus.realBalance?.toFixed(2)}</strong></div>
            <div><span style={{ color:'rgba(255,255,255,0.4)' }}>Total open bot exposure:</span> <strong className="mono">${exchangeStatus.totalExposure?.toFixed(2)}</strong></div>
            {!exchangeStatus.sufficient && <div style={{ color:'#ff5050' }}><span style={{ color:'rgba(255,255,255,0.4)' }}>Shortfall:</span> <strong className="mono">${exchangeStatus.shortfall?.toFixed(2)}</strong></div>}
          </div>
        </div>
      )}

      {/* Quick Controls — the most-used actions, one click, no page navigation */}
      <div className="card" style={{ marginBottom:'1.5rem', border:'1px solid rgba(0,212,255,0.2)' }}>
        <div style={{ fontWeight:700, marginBottom:'1rem', display:'flex', alignItems:'center', gap:'.5rem' }}>
          🎛️ Quick Controls
        </div>
        <div style={{ display:'flex', gap:'.75rem', flexWrap:'wrap', marginBottom:'1rem' }}>
          <button className={`btn ${settings.trading_halted ? 'btn-success' : 'btn-danger'}`} disabled={busy==='trading_halted'}
            onClick={() => toggleSetting('trading_halted', !settings.trading_halted)}>
            {settings.trading_halted ? '▶ Resume New Trades' : '⏸ Halt New Trades'}
          </button>
          <button className={`btn ${settings.maintenance_mode ? 'btn-success' : 'btn-danger'}`} disabled={busy==='maintenance_mode'}
            onClick={() => toggleSetting('maintenance_mode', !settings.maintenance_mode)}>
            {settings.maintenance_mode ? '▶ Exit Maintenance' : '🔒 Full Maintenance Mode'}
          </button>
          <a href="/risk-controls" className="btn" style={{ background:'rgba(255,255,255,0.05)' }}>🚨 Per-Asset Halt / Emergency Close-All →</a>
        </div>
        <div style={{ display:'flex', gap:'.5rem', alignItems:'center', paddingTop:'.75rem', borderTop:'1px solid rgba(255,255,255,0.06)' }}>
          <input className="input" placeholder="Wallet address"
            value={freezeInput} onChange={e => setFreezeInput(e.target.value)} style={{ flex:1, minWidth:200 }} />
          <button className="btn btn-danger btn-sm" disabled={busy==='freeze' || !freezeInput.trim()} onClick={() => quickFreeze(true)}>Freeze</button>
          <button className="btn btn-success btn-sm" disabled={busy==='freeze' || !freezeInput.trim()} onClick={() => quickFreeze(false)}>Unfreeze</button>
          <button className="btn btn-danger btn-sm" disabled={busy==='ban' || !freezeInput.trim()} onClick={() => quickBan(true)}>Ban</button>
          <button className="btn btn-success btn-sm" disabled={busy==='ban' || !freezeInput.trim()} onClick={() => quickBan(false)}>Unban</button>
        </div>
      </div>

      {/* Main stats */}
      <div className="grid-4">
        {[
          { label:'Pool Balance', value:`$${(data?.totalUserBalances||0).toFixed(2)}`, sub:'Total user balances', color:'#00ffaa' },
          { label:'Open Exposure', value:`$${(data?.totalExposure||0).toFixed(2)}`, sub:`${data?.openTradesCount||0} open trades`, color:'#ffaa00' },
          { label:'Safety Buffer', value:`$${buffer.toFixed(2)}`, sub:`${bufferPct.toFixed(1)}% of pool`, color: buffer > 0 ? '#00ffaa' : '#ff5050' },
          { label:'Total Users', value: data?.totalUsers||0, sub:`${data?.frozenUsers||0} frozen` },
        ].map((s,i) => (
          <div className="card" key={i}>
            <div className="stat-label">{s.label}</div>
            <div className="stat-value" style={{ color: s.color||'#fff', fontSize:'1.4rem' }}>{loading ? '...' : s.value}</div>
            <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.3)', marginTop:'.2rem' }}>{s.sub}</div>
          </div>
        ))}
      </div>

      {/* Today stats */}
      <div className="grid-4" style={{ marginBottom:'1.5rem' }}>
        {[
          { label:"Today's Deposits", value: data?.todayDeposits||0, color:'#00d4ff' },
          { label:"Today's Withdrawals", value: data?.todayWithdrawals||0, color:'#ffaa00' },
          { label:'New Users Today', value: data?.todayUsers||0, color:'#00ffaa' },
          { label:'All Time Deposited', value:`$${(data?.totalDeposited||0).toFixed(0)}`, color:'#fff' },
        ].map((s,i) => (
          <div className="card" key={i}>
            <div className="stat-label">{s.label}</div>
            <div className="stat-value" style={{ color:s.color, fontSize:'1.3rem' }}>{loading ? '...' : s.value}</div>
          </div>
        ))}
      </div>

      <div className="grid-2">
        {/* Pending withdrawals */}
        <div>
          <div style={{ fontWeight:700, marginBottom:'.75rem', display:'flex', alignItems:'center', gap:'.5rem' }}>
            💸 Pending Withdrawals
            {(data?.pendingWithdrawals?.length||0) > 0 && <span className="badge badge-yellow">{data.pendingWithdrawals.length}</span>}
          </div>
          <div className="card" style={{ padding:0 }}>
            {!data?.pendingWithdrawals?.length ? (
              <div className="empty-state">No pending withdrawals ✓</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Wallet</th><th>Amount</th><th>Destination</th><th>Actions</th></tr></thead>
                  <tbody>
                    {data.pendingWithdrawals.map(w => (
                      <tr key={w._id}>
                        <td className="mono muted" style={{ fontSize:'.72rem' }}>{w.walletAddress?.slice(0,8)}...{w.walletAddress?.slice(-4)}</td>
                        <td style={{ fontWeight:700, color:'#ffaa00' }}>${w.amountUsdt?.toFixed(2)}</td>
                        <td className="mono muted" style={{ fontSize:'.72rem' }}>{w.destinationAddress?.slice(0,10)}...</td>
                        <td>
                          <div style={{ display:'flex', gap:'.35rem' }}>
                            <button className="btn btn-success btn-sm" onClick={() => completeWithdrawal(w._id, w.walletAddress)}>✓ Done</button>
                            <button className="btn btn-danger btn-sm" onClick={() => rejectWithdrawal(w._id, w.walletAddress)}>✕</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Pending deposits */}
        <div>
          <div style={{ fontWeight:700, marginBottom:'.75rem', display:'flex', alignItems:'center', gap:'.5rem' }}>
            💰 Pending Deposits
            {(data?.pendingDeposits?.length||0) > 0 && <span className="badge badge-blue">{data.pendingDeposits.length}</span>}
          </div>
          <div className="card" style={{ padding:0 }}>
            {!data?.pendingDeposits?.length ? (
              <div className="empty-state">No pending deposits ✓</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Wallet</th><th>Amount</th><th>TX Hash</th><th>Action</th></tr></thead>
                  <tbody>
                    {data.pendingDeposits.map(d => (
                      <tr key={d._id}>
                        <td className="mono muted" style={{ fontSize:'.72rem' }}>{d.walletAddress?.slice(0,8)}...</td>
                        <td style={{ fontWeight:700, color:'#00d4ff' }}>${d.amountUsdt?.toFixed(2)}</td>
                        <td>
                          <a href={`https://bscscan.com/tx/${d.txHash}`} target="_blank" rel="noreferrer"
                            className="mono muted" style={{ fontSize:'.72rem', color:'#00d4ff' }}>
                            {d.txHash?.slice(0,12)}... ↗
                          </a>
                        </td>
                        <td>
                          <button className="btn btn-success btn-sm" onClick={() => approveDeposit(d._id, d.walletAddress)}>✓ Approve</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent trades */}
      <div style={{ marginTop:'1.5rem' }}>
        <div style={{ fontWeight:700, marginBottom:'.75rem' }}>⚡ Recent Open Trades</div>
        <div className="card" style={{ padding:0 }}>
          {!data?.recentTrades?.length ? (
            <div className="empty-state">No open trades</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Wallet</th><th>Asset</th><th>Direction</th><th>Margin</th><th>Leverage</th><th>Entry Price</th><th>Opened</th></tr></thead>
                <tbody>
                  {data.recentTrades.map(t => (
                    <tr key={t._id}>
                      <td className="mono muted" style={{ fontSize:'.72rem' }}>{t.walletAddress?.slice(0,8)}...</td>
                      <td><strong>{t.symbol}</strong></td>
                      <td><span className={`badge ${t.direction==='buy'?'badge-green':'badge-red'}`}>{t.direction?.toUpperCase()}</span></td>
                      <td className="mono">${(t.amount||0).toFixed(2)}</td>
                      <td><span className="badge badge-blue">{t.leverage}x</span></td>
                      <td className="mono" style={{ fontSize:'.78rem' }}>${(t.entryPrice||0).toFixed(4)}</td>
                      <td className="muted" style={{ fontSize:'.75rem' }}>{new Date(t.openedAt).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
