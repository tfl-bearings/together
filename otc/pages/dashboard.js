import { useState, useEffect, useCallback } from 'react';
import Head from 'next/head';
import Link from 'next/link';

export default function Dashboard({ walletAddress, walletConnected, onConnect }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [closing, setClosing] = useState(null);
  const [msg, setMsg] = useState('');
  const [notifications, setNotifications] = useState([]);

  const fetchData = useCallback(async () => {
    if (!walletAddress) { setLoading(false); return; }
    try {
      const res = await fetch(`/api/dashboard?wallet=${walletAddress}`);
      const d = await res.json();
      setData(d);
    } catch (_) {}
    setLoading(false);
  }, [walletAddress]);

  const fetchNotifications = useCallback(async () => {
    if (!walletAddress) return;
    try {
      const r = await fetch('/api/notifications');
      const d = await r.json();
      setNotifications(d.notifications || []);
    } catch (_) {}
  }, [walletAddress]);

  useEffect(() => {
    fetchData();
    fetchNotifications();
    const interval = setInterval(() => { fetchData(); fetchNotifications(); }, 30000); // refresh every 30s
    return () => clearInterval(interval);
  }, [fetchData, fetchNotifications]);

  const dismissNotification = async (id) => {
    setNotifications(prev => prev.filter(n => n._id !== id)); // optimistic
    try {
      await fetch('/api/notifications', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
    } catch (_) {}
  };

  const closeTrade = async (tradeId, symbol) => {
    setClosing(tradeId);
    try {
      const res = await fetch('/api/close-trade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddress, tradeId }),
      });
      const d = await res.json();
      if (d.success) {
        setMsg(`${symbol} closed | P&L: ${d.pnl >= 0 ? '+' : ''}$${d.pnl?.toFixed(2)}`);
        fetchData();
        setTimeout(() => setMsg(''), 5000);
      } else {
        setMsg(`Error: ${d.error}`);
      }
    } catch (_) { setMsg('Network error'); }
    setClosing(null);
  };

  if (!walletConnected) {
    return (
      <div style={{ display:'flex', alignItems:'center', justifyContent:'center', minHeight:'60vh' }}>
        <div style={{ textAlign:'center' }}>
          <div style={{ fontSize:'3rem', marginBottom:'1rem' }}>📊</div>
          <div style={{ fontSize:'1.1rem', fontWeight:600, marginBottom:'.5rem' }}>Sign up to start trading</div>
          <div style={{ color:'rgba(255,255,255,0.4)', fontSize:'.85rem', marginBottom:'1.5rem' }}>Access your dashboard, open trades, and portfolio</div>
          <button className="btn btn-primary" onClick={onConnect}>Sign Up</button>
        </div>
      </div>
    );
  }

  const stats = data?.stats || {};
  const openTrades = data?.openTrades || [];
  const totalOpenPnl = openTrades.reduce((s, t) => s + (t.pnl || 0), 0);

  return (
    <>
      <Head><title>Dashboard | SnipeXTrade</title></Head>

      {notifications.filter(n => !n.read).map(n => (
        <div key={n._id} style={{ background:'rgba(0,212,255,0.06)', border:'1px solid rgba(0,212,255,0.25)', borderRadius:10, padding:'.85rem 1rem', marginBottom:'1rem', display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:'1rem' }}>
          <div style={{ fontSize:'.85rem' }}>
            <div style={{ fontWeight:600, marginBottom:'.15rem', color:'#00d4ff' }}>📢 Message from SnipeXTrade</div>
            <div style={{ color:'rgba(255,255,255,0.8)' }}>{n.message}</div>
            <div style={{ fontSize:'.7rem', color:'rgba(255,255,255,0.35)', marginTop:'.25rem' }}>{new Date(n.createdAt).toLocaleString()}</div>
          </div>
          <button className="btn btn-secondary" style={{ flexShrink:0 }} onClick={() => dismissNotification(n._id)}>Dismiss</button>
        </div>
      ))}

      {data?.frozen && (
        <div style={{ background:'rgba(255,80,80,0.08)', border:'1px solid rgba(255,80,80,0.3)', borderRadius:10, padding:'.85rem 1rem', marginBottom:'1.5rem', color:'#ff5050', fontSize:'.85rem' }}>
          ⚠ Your account has been frozen. Please contact support.
        </div>
      )}
      {data?.kycStatus === 'none' && (data?.balance || 0) >= 1000 && (
        <div style={{ background:'rgba(255,170,0,0.06)', border:'1px solid rgba(255,170,0,0.25)', borderRadius:10, padding:'.85rem 1rem', marginBottom:'1.5rem', color:'#ffaa00', fontSize:'.85rem' }}>
          ⚠ KYC verification required for accounts above $1,000. <Link href="/settings" style={{ color:'#ffaa00', textDecoration:'underline' }}>Complete KYC →</Link>
        </div>
      )}
      {!data?.aiSubscriptionActive && (
        <div style={{ background:'var(--accent-bg)', border:'1px solid var(--border-strong)', borderRadius:10, padding:'1rem 1.25rem', marginBottom:'1.5rem', display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:'.75rem' }}>
          <div>
            <div style={{ fontWeight:700, fontSize:'.9rem', marginBottom:'.15rem' }}>Let AlgoBot trade for you</div>
            <div style={{ color:'var(--text2)', fontSize:'.8rem' }}>Real market signals, executed automatically on the real exchange — no screen-watching required.</div>
          </div>
          <Link href="/algobot" className="btn btn-primary" style={{ flexShrink:0 }}>Learn more →</Link>
        </div>
      )}

      {msg && (
        <div style={{ background: msg.startsWith('Error') ? 'rgba(255,80,80,0.06)' : 'rgba(0,255,170,0.06)', border:`1px solid ${msg.startsWith('Error') ? 'rgba(255,80,80,0.2)' : 'rgba(0,255,170,0.2)'}`, borderRadius:8, padding:'.65rem 1rem', marginBottom:'1rem', fontSize:'.82rem', color: msg.startsWith('Error') ? '#ff5050' : '#00ffaa' }}>
          {msg}
        </div>
      )}

      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'1.5rem', flexWrap:'wrap', gap:'1rem' }}>
        <div className="page-title">Dashboard</div>
        <Link href="/trade" className="btn btn-primary">⚡ Open Trade</Link>
      </div>

      {/* Stats */}
      <div className="grid-4" style={{ marginBottom:'1.5rem' }}>
        {[
          { label:'Balance', value: loading ? '...' : `$${(data?.balance || 0).toFixed(2)}`, sub:'USDT', color:'#00ffaa' },
          { label:'Open P&L', value: loading ? '...' : `${totalOpenPnl >= 0 ? '+' : ''}$${totalOpenPnl.toFixed(2)}`, sub:'Live', color: totalOpenPnl >= 0 ? '#00ffaa' : '#ff5050' },
          { label:'Total P&L', value: loading ? '...' : `${(stats.totalPnl||0) >= 0 ? '+' : ''}$${(stats.totalPnl||0).toFixed(2)}`, sub:'All time', color: (stats.totalPnl||0) >= 0 ? '#00ffaa' : '#ff5050' },
          { label:'Win Rate', value: loading ? '...' : `${stats.winRate || 0}%`, sub:`${stats.wins||0}W / ${stats.losses||0}L` },
        ].map((s, i) => (
          <div className="card" key={i}>
            <div className="card-title">{s.label}</div>
            <div style={{ fontSize:'1.5rem', fontWeight:700, color: s.color || '#fff' }}>{s.value}</div>
            <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.3)', marginTop:'.2rem' }}>{s.sub}</div>
          </div>
        ))}
      </div>

      {/* Open Trades */}
      <div style={{ fontWeight:600, marginBottom:'.75rem', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
        <span>Open Positions <span style={{ color:'rgba(255,255,255,0.3)', fontSize:'.8rem', fontWeight:400 }}>({openTrades.length})</span></span>
        <span style={{ fontSize:'.75rem', color:'rgba(255,255,255,0.3)' }}>Auto-refreshes every 30s</span>
      </div>
      <div className="card" style={{ marginBottom:'1.5rem', padding:0 }}>
        {loading ? (
          <div className="empty-state"><div className="spinner" style={{ margin:'0 auto .75rem' }} />Loading positions...</div>
        ) : openTrades.length === 0 ? (
          <div className="empty-state">
            <div style={{ fontSize:'2rem', marginBottom:'.5rem' }}>📭</div>
            No open positions. <Link href="/trade" style={{ color:'#00ffaa' }}>Open a trade →</Link>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="rt">
              <thead>
                <tr>
                  <th>Asset</th>
                  <th>Direction</th>
                  <th>Margin</th>
                  <th>Leverage</th>
                  <th>Entry Price</th>
                  <th>Current</th>
                  <th>P&L</th>
                  <th>P&L %</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {openTrades.map(trade => (
                  <tr key={trade._id}>
                    <td data-label="Asset"><strong>{trade.symbol}</strong></td>
                    <td data-label="Direction"><span className={`badge ${trade.direction === 'buy' ? 'badge-green' : 'badge-red'}`}>{trade.direction.toUpperCase()}</span></td>
                    <td data-label="Margin" className="mono">${(trade.amount||0).toFixed(2)}</td>
                    <td data-label="Leverage"><span className="badge badge-blue">{trade.leverage}x</span></td>
                    <td data-label="Entry Price" className="mono">${(trade.entryPrice||0).toFixed(4)}</td>
                    <td data-label="Current" className="mono">${(trade.currentPrice||0).toFixed(4)}</td>
                    <td data-label="P&L" className="mono" style={{ color: (trade.pnl||0) >= 0 ? '#00ffaa' : '#ff5050', fontWeight:600 }}>
                      {(trade.pnl||0) >= 0 ? '+' : ''}${(trade.pnl||0).toFixed(2)}
                    </td>
                    <td data-label="P&L %" style={{ color: (trade.pnlPercent||0) >= 0 ? '#00ffaa' : '#ff5050' }}>
                      {(trade.pnlPercent||0) >= 0 ? '+' : ''}{(trade.pnlPercent||0).toFixed(2)}%
                    </td>
                    <td data-label="" className="rt-action">
                      <button className="btn btn-danger" style={{ fontSize:'.72rem', padding:'.3rem .65rem' }}
                        onClick={() => closeTrade(trade._id, trade.symbol)} disabled={closing === trade._id}>
                        {closing === trade._id ? '...' : 'Close'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Quick links */}
      <div className="grid-3">
        {[
          { href:'/wallet', icon:'💳', title:'Deposit USDT', sub:'Fund your account' },
          { href:'/history', icon:'📋', title:'Trade History', sub:`${stats.totalTrades||0} trades closed` },
          { href:'/settings', icon:'⚙️', title:'Settings & KYC', sub:'Profile & verification' },
        ].map((card, i) => (
          <Link key={i} href={card.href} style={{ display:'block' }}>
            <div className="card" style={{ cursor:'pointer', transition:'border-color .15s' }}
              onMouseEnter={e => e.currentTarget.style.borderColor='rgba(0,255,170,0.2)'}
              onMouseLeave={e => e.currentTarget.style.borderColor='rgba(255,255,255,0.07)'}>
              <div style={{ fontSize:'1.5rem', marginBottom:'.5rem' }}>{card.icon}</div>
              <div style={{ fontWeight:600, fontSize:'.9rem' }}>{card.title}</div>
              <div style={{ fontSize:'.78rem', color:'rgba(255,255,255,0.35)', marginTop:'.2rem' }}>{card.sub}</div>
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}
