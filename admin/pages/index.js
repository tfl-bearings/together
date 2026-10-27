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

  const rejectDeposit = async (depositId, walletAddress, amount) => {
    const reason = prompt(`Decline this $${amount} USDT deposit. Reason (shown in admin logs, optional):`);
    if (reason === null) return;
    const res = await fetch('/api/users', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action:'reject_deposit', walletAddress, depositId, reason }) });
    const d = await res.json();
    setActionMsg(d.success ? `Deposit declined — no funds credited` : `Error: ${d.error}`);
    fetchData();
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

  // Real 7-day revenue trend, plotted as an SVG path — actual daily totals
  // from the API, not decorative data. Empty days just aren't in the
  // aggregation, so we fill zeros for any day with no closed trades.
  const revenueSeries = (() => {
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      days.push(d.toISOString().slice(0, 10));
    }
    return days.map(day => (data?.dailyRevenue || []).find(r => r._id === day)?.revenue || 0);
  })();
  const maxRev = Math.max(...revenueSeries, 1);
  const minRev = Math.min(...revenueSeries, 0);
  const range = maxRev - minRev || 1;
  const chartW = 640, chartH = 170;
  const revenuePath = revenueSeries.map((v, i) => {
    const x = (chartW / (revenueSeries.length - 1)) * i;
    const y = chartH - ((v - minRev) / range) * chartH;
    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const revenueFillPath = `${revenuePath} L${chartW},${chartH} L0,${chartH} Z`;
  const weekTotal = revenueSeries.reduce((a, b) => a + b, 0);

  return (
    <>
      <Head><title>Overview | Bitget FX Markets Admin</title></Head>

      {actionMsg && (
        <div style={{ background: actionMsg.startsWith('Error') ? 'rgba(255,80,80,0.06)' : 'rgba(0,224,168,0.06)', border:`1px solid ${actionMsg.startsWith('Error') ? 'rgba(255,80,80,0.2)' : 'rgba(0,224,168,0.2)'}`, borderRadius:8, padding:'.65rem 1rem', marginBottom:'1rem', fontSize:'.82rem', color: actionMsg.startsWith('Error') ? '#ff5050' : '#00E0A8' }}>
          {actionMsg}
        </div>
      )}

      <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', marginBottom:'1.4rem' }}>
        <div>
          <div style={{ fontSize:'1.7rem', fontWeight:700, letterSpacing:'-0.01em' }}>Overview</div>
          <div style={{ fontSize:'.85rem', color:'#8A93A6', marginTop:'.25rem' }}>How Bitget FX Markets is doing, straight from your database.</div>
        </div>
      </div>

      {/* Binance account balance vs. what AlgoBot could actually need — this is
          the custody gap: user deposits sit in your BSC wallet, but bot trades
          execute on Binance, which needs its own separately-funded balance. */}
      {exchangeStatus?.configured === false ? (
        <div className="card" style={{ marginBottom:'1.2rem', border:'1px solid rgba(255,170,0,0.3)', background:'rgba(255,170,0,0.03)' }}>
          <div style={{ fontWeight:700, color:'#ffaa00' }}>⚠ Binance API not configured on this project</div>
          <div style={{ fontSize:'.8rem', color:'rgba(255,255,255,0.5)', marginTop:'.3rem' }}>
            Set EXCHANGE_API_KEY and EXCHANGE_API_SECRET here too (same values as the otc project) to see real balance vs. bot exposure.
          </div>
        </div>
      ) : exchangeStatus?.error ? (
        <div className="card" style={{ marginBottom:'1.2rem', border:'1px solid rgba(255,80,80,0.3)', background:'rgba(255,80,80,0.03)' }}>
          <div style={{ fontWeight:700, color:'#ff5050' }}>⚠ Could not check Binance balance</div>
          <div style={{ fontSize:'.8rem', color:'rgba(255,255,255,0.5)', marginTop:'.3rem' }}>{exchangeStatus.error}</div>
        </div>
      ) : exchangeStatus?.configured && (
        <div className="card" style={{ marginBottom:'1.2rem', border: exchangeStatus.sufficient ? '1px solid rgba(0,224,168,0.25)' : '1px solid rgba(255,80,80,0.4)', background: exchangeStatus.sufficient ? 'rgba(0,224,168,0.03)' : 'rgba(255,80,80,0.05)' }}>
          <div style={{ fontWeight:700, marginBottom:'.5rem', color: exchangeStatus.sufficient ? '#00E0A8' : '#ff5050' }}>
            {exchangeStatus.sufficient ? '✓ Binance balance covers current bot exposure' : '⚠ Binance balance is BELOW current bot exposure — orders may fail'}
          </div>
          <div style={{ display:'flex', gap:'2rem', fontSize:'.85rem' }}>
            <div><span style={{ color:'rgba(255,255,255,0.4)' }}>Real Binance USDT:</span> <strong className="mono">${exchangeStatus.realBalance?.toFixed(2)}</strong></div>
            <div><span style={{ color:'rgba(255,255,255,0.4)' }}>Total open bot exposure:</span> <strong className="mono">${exchangeStatus.totalExposure?.toFixed(2)}</strong></div>
            {!exchangeStatus.sufficient && <div style={{ color:'#ff5050' }}><span style={{ color:'rgba(255,255,255,0.4)' }}>Shortfall:</span> <strong className="mono">${exchangeStatus.shortfall?.toFixed(2)}</strong></div>}
          </div>
        </div>
      )}

      {/* Emergency controls strip */}
      <div style={{ display:'flex', gap:'.6rem', flexWrap:'wrap', marginBottom:'1.2rem', alignItems:'center' }}>
        <button className="mono" disabled={busy==='trading_halted'} onClick={() => toggleSetting('trading_halted', !settings.trading_halted)}
          style={{ display:'flex', alignItems:'center', gap:'.5rem', padding:'.6rem 1rem', borderRadius:9,
            border:`1px solid ${settings.trading_halted ? 'rgba(0,224,168,0.3)' : 'rgba(255,107,135,0.3)'}`,
            background: settings.trading_halted ? 'rgba(0,224,168,0.08)' : 'rgba(255,107,135,0.08)',
            color: settings.trading_halted ? '#00E0A8' : '#FF6B87', fontFamily:'inherit', fontSize:'.8rem', fontWeight:600, cursor:'pointer' }}>
          <span style={{ width:7, height:7, borderRadius:'50%', background: settings.trading_halted ? '#00E0A8' : '#FF6B87' }} />
          {settings.trading_halted ? 'Resume New Trades' : 'Halt New Trades'}
        </button>
        <button className="mono" disabled={busy==='maintenance_mode'} onClick={() => toggleSetting('maintenance_mode', !settings.maintenance_mode)}
          style={{ display:'flex', alignItems:'center', gap:'.5rem', padding:'.6rem 1rem', borderRadius:9,
            border:`1px solid ${settings.maintenance_mode ? 'rgba(0,224,168,0.3)' : 'rgba(255,107,135,0.3)'}`,
            background: settings.maintenance_mode ? 'rgba(0,224,168,0.08)' : 'rgba(255,107,135,0.08)',
            color: settings.maintenance_mode ? '#00E0A8' : '#FF6B87', fontFamily:'inherit', fontSize:'.8rem', fontWeight:600, cursor:'pointer' }}>
          <span style={{ width:7, height:7, borderRadius:'50%', background: settings.maintenance_mode ? '#00E0A8' : '#FF6B87' }} />
          {settings.maintenance_mode ? 'Exit Maintenance' : 'Full Maintenance Mode'}
        </button>
        <div style={{ flex:1 }} />
        <div style={{ display:'flex', alignItems:'center', gap:'.5rem', padding:'.6rem 1rem', borderRadius:9, border:'1px solid #242C3B', background:'#151B26', color:'#8A93A6', fontSize:'.78rem' }}>
          Buffer <span className="mono" style={{ color: buffer > 0 ? '#00E0A8' : '#ff5050', fontWeight:600, marginLeft:4 }}>{bufferPct.toFixed(1)}%</span>
        </div>
      </div>

      {/* Freeze/ban quick action row — kept from before, restyled */}
      <div className="card" style={{ marginBottom:'1.2rem', display:'flex', gap:'.5rem', alignItems:'center', flexWrap:'wrap' }}>
        <input className="input" placeholder="Wallet address" value={freezeInput} onChange={e => setFreezeInput(e.target.value)} style={{ flex:1, minWidth:200 }} />
        <button className="btn btn-danger btn-sm" disabled={busy==='freeze' || !freezeInput.trim()} onClick={() => quickFreeze(true)}>Freeze</button>
        <button className="btn btn-success btn-sm" disabled={busy==='freeze' || !freezeInput.trim()} onClick={() => quickFreeze(false)}>Unfreeze</button>
        <button className="btn btn-danger btn-sm" disabled={busy==='ban' || !freezeInput.trim()} onClick={() => quickBan(true)}>Ban</button>
        <button className="btn btn-success btn-sm" disabled={busy==='ban' || !freezeInput.trim()} onClick={() => quickBan(false)}>Unban</button>
      </div>

      {/* Stat cards — icon badge + big number + trend, matches the approved preview */}
      <div className="ov-stats">
        {[
          { label:'POOL BALANCE', value:`$${(data?.totalUserBalances||0).toFixed(2)}`, trend:'Total user balances', badge:'#00E0A8', badgeBg:'rgba(0,224,168,0.12)' },
          { label:'OPEN EXPOSURE', value:`$${(data?.totalExposure||0).toFixed(2)}`, trend:`${data?.openTradesCount||0} open trades`, badge:'#FFB454', badgeBg:'rgba(255,180,84,0.12)' },
          { label:'SAFETY BUFFER', value:`$${buffer.toFixed(2)}`, trend:`${bufferPct.toFixed(1)}% of pool`, badge: buffer > 0 ? '#00E0A8' : '#FF6B87', badgeBg: buffer > 0 ? 'rgba(0,224,168,0.12)' : 'rgba(255,107,135,0.12)' },
          { label:'TOTAL USERS', value: data?.totalUsers||0, trend:`${data?.frozenUsers||0} frozen`, badge:'#5AA9E6', badgeBg:'rgba(90,169,230,0.12)' },
          { label:'NEW USERS TODAY', value: data?.todayUsers||0, trend:`${data?.todayDeposits||0} deposits today`, badge:'#00E0A8', badgeBg:'rgba(0,224,168,0.12)' },
        ].map((s,i) => (
          <div key={i} style={{ background:'#151B26', border:'1px solid #242C3B', borderRadius:12, padding:'1rem', position:'relative' }}>
            <div style={{ position:'absolute', top:14, right:14, width:26, height:26, borderRadius:7, background:s.badgeBg, display:'flex', alignItems:'center', justifyContent:'center' }}>
              <span style={{ width:8, height:8, borderRadius:'50%', background:s.badge, display:'block' }} />
            </div>
            <div style={{ fontSize:'.66rem', fontWeight:700, letterSpacing:'.03em', color:'#6B7386', marginBottom:'.5rem', paddingRight:'2rem' }}>{s.label}</div>
            <div className="mono" style={{ fontSize:'1.25rem', fontWeight:600, color:'#EDF0F6' }}>{loading ? '...' : s.value}</div>
            <div style={{ fontSize:'.68rem', color:'#6B7386', marginTop:'.3rem' }}>{s.trend}</div>
          </div>
        ))}
      </div>

      {/* Revenue trend + top traders */}
      <div className="ov-split">
        <div style={{ background:'#151B26', border:'1px solid #242C3B', borderRadius:12, padding:'1.2rem' }}>
          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'.9rem' }}>
            <div>
              <div style={{ fontSize:'.88rem', fontWeight:700 }}>Internal Trading Revenue</div>
              <div style={{ fontSize:'.72rem', color:'#6B7386', marginTop:2 }}>Last 7 days, real daily totals</div>
            </div>
            <div className="mono" style={{ fontSize:'.85rem', fontWeight:700, color: weekTotal >= 0 ? '#00E0A8' : '#ff5050' }}>
              {weekTotal >= 0 ? '+' : ''}${weekTotal.toFixed(2)}
            </div>
          </div>
          {weekTotal === 0 && revenueSeries.every(v => v === 0) ? (
            <div className="empty-state">No closed internal trades in the last 7 days.</div>
          ) : (
            <svg width="100%" height="170" viewBox={`0 0 ${chartW} ${chartH}`} preserveAspectRatio="none">
              <line x1="0" y1={chartH*0.25} x2={chartW} y2={chartH*0.25} stroke="#1B2230" strokeWidth="1" />
              <line x1="0" y1={chartH*0.6} x2={chartW} y2={chartH*0.6} stroke="#1B2230" strokeWidth="1" />
              <path d={revenueFillPath} fill="#00E0A8" opacity="0.12" />
              <path d={revenuePath} fill="none" stroke="#00E0A8" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            </svg>
          )}
        </div>

        <div style={{ background:'#151B26', border:'1px solid #242C3B', borderRadius:12, padding:'1.2rem' }}>
          <div style={{ fontSize:'.88rem', fontWeight:700 }}>Top Traders by Volume</div>
          <div style={{ fontSize:'.72rem', color:'#6B7386', marginTop:2, marginBottom:'.9rem' }}>All-time, exposure across every trade</div>
          {!data?.topTraders?.length ? (
            <div className="empty-state">No trades yet.</div>
          ) : data.topTraders.map((t, i) => (
            <div key={t.wallet} style={{ display:'flex', alignItems:'center', gap:'.6rem', padding:'.5rem 0' }}>
              <div className="mono" style={{ width:16, fontSize:'.7rem', color:'#4C566E', flexShrink:0 }}>{i+1}</div>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ display:'flex', justifyContent:'space-between', marginBottom:4 }}>
                  <span className="mono" style={{ fontSize:'.72rem', color:'#C7CCDA' }}>{t.wallet?.slice(0,8)}...{t.wallet?.slice(-4)}</span>
                  <span className="mono" style={{ fontSize:'.72rem', fontWeight:600, color:'#EDF0F6' }}>${t.volume.toFixed(0)}</span>
                </div>
                <div style={{ height:4, background:'#10141D', borderRadius:2, overflow:'hidden' }}>
                  <div style={{ height:'100%', width:`${t.barPercent}%`, background:'#00E0A8', borderRadius:2 }} />
                </div>
              </div>
            </div>
          ))}
        </div>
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
                          {d.txHash ? (
                            <a href={d.network === 'TRON (TRC-20)' ? `https://tronscan.org/#/transaction/${d.txHash}` : `https://bscscan.com/tx/${d.txHash}`} target="_blank" rel="noreferrer"
                              className="mono muted" style={{ fontSize:'.72rem', color:'#00d4ff' }}>
                              {d.txHash.slice(0,12)}... ↗
                            </a>
                          ) : (
                            <a href="/deposits" style={{ fontSize:'.72rem', color:'#FFB547' }}>Screenshot only: review in Deposits</a>
                          )}
                        </td>
                        <td>
                          <button className="btn btn-success btn-sm" onClick={() => approveDeposit(d._id, d.walletAddress)}>✓ Approve</button>
                          <button className="btn btn-danger btn-sm" onClick={() => rejectDeposit(d._id, d.walletAddress, d.amountUsdt)}>✕ Decline</button>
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
