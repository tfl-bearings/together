import { useState, useEffect, useCallback } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import Icon from '../components/Icon';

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
      <div className="gate">
        <div className="empty-state">
          <div className="empty-icon"><Icon name="chart" size={22} /></div>
          <div className="empty-title">Sign up to start trading</div>
          Access your dashboard, open trades, and portfolio
          <div><button className="btn btn-primary" onClick={onConnect}>Sign Up</button></div>
        </div>
      </div>
    );
  }

  const stats = data?.stats || {};
  const openTrades = data?.openTrades || [];
  const totalOpenPnl = openTrades.reduce((s, t) => s + (t.pnl || 0), 0);
  const isError = msg.startsWith('Error') || msg.startsWith('Network');
  const usd = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const signed = (n) => `${n >= 0 ? '+' : '-'}$${usd(Math.abs(n))}`;
  const tone = (n) => (n >= 0 ? 'var(--accent)' : 'var(--danger)');

  return (
    <>
      <Head><title>Dashboard | Bitway FX Markets</title></Head>

      {notifications.filter(n => !n.read).map(n => (
        <div key={n._id} className="alert alert-info" style={{ alignItems:'center' }}>
          <Icon name="bell" size={18} />
          <div className="alert-body">
            <div className="alert-title">Message from Bitway FX Markets</div>
            <div style={{ color:'var(--text2)' }}>{n.message}</div>
            <div style={{ fontSize:'.72rem', color:'var(--text3)', marginTop:'.2rem' }}>{new Date(n.createdAt).toLocaleString()}</div>
          </div>
          <button className="btn btn-secondary btn-sm" style={{ flexShrink:0 }} onClick={() => dismissNotification(n._id)}>Dismiss</button>
        </div>
      ))}

      {data?.frozen && (
        <div className="alert alert-danger" role="alert">
          <Icon name="alert" size={18} />
          <div className="alert-body">Your account has been frozen. Please contact support.</div>
        </div>
      )}
      {data?.kycStatus === 'none' && (data?.balance || 0) >= 1000 && (
        <div className="alert alert-warning">
          <Icon name="shield" size={18} />
          <div className="alert-body">KYC verification required for accounts above $1,000. <Link href="/settings">Complete KYC</Link></div>
        </div>
      )}

      {msg && (
        <div className={`alert ${isError ? 'alert-danger' : 'alert-success'}`} role="status">
          <Icon name={isError ? 'alert' : 'check'} size={18} />
          <div className="alert-body">{msg}</div>
        </div>
      )}

      <div className="page-head">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <div className="page-sub">Your account at a glance</div>
        </div>
        <Link href="/trade" className="btn btn-primary"><Icon name="bolt" size={16} /> Open Trade</Link>
      </div>

      {/* Stats */}
      <div className="grid-4" style={{ marginBottom:'1.25rem' }}>
        <div className="card">
          <div className="card-title"><Icon name="wallet" size={15} /> Balance</div>
          <div className="card-value">{loading ? '—' : `$${usd(data?.account?.balance ?? data?.balance ?? 0)}`}</div>
          <div className="card-sub">
            {(data?.account?.margin || 0) > 0
              ? `Equity ${data.account.equity == null ? '—' : '$' + usd(data.account.equity)} · Free margin ${data.account.freeMargin == null ? '—' : '$' + usd(data.account.freeMargin)}`
              : 'USDT'}
          </div>
        </div>
        <div className="card">
          <div className="card-title"><span className="live-dot" /> Open P&L</div>
          <div className="card-value" style={{ color: loading ? undefined : tone(totalOpenPnl) }}>{loading ? '—' : signed(totalOpenPnl)}</div>
          <div className="card-sub">{openTrades.length} open position{openTrades.length === 1 ? '' : 's'}</div>
        </div>
        <div className="card">
          <div className="card-title"><Icon name="chart" size={15} /> Total P&L</div>
          <div className="card-value" style={{ color: loading ? undefined : tone(stats.totalPnl || 0) }}>{loading ? '—' : signed(stats.totalPnl || 0)}</div>
          <div className="card-sub">All time</div>
        </div>
        <div className="card">
          <div className="card-title"><Icon name="check" size={15} /> Win rate</div>
          <div className="card-value">{loading ? '—' : `${stats.winRate || 0}%`}</div>
          <div className="meter" aria-hidden="true"><span style={{ width:`${Math.min(100, Math.max(0, stats.winRate || 0))}%` }} /></div>
          <div className="card-sub">{stats.wins || 0} wins · {stats.losses || 0} losses</div>
        </div>
      </div>

      {!data?.aiSubscriptionActive && (
        <div className="card" style={{ display:'flex', alignItems:'center', gap:'1rem', flexWrap:'wrap', marginBottom:'1.25rem',
          background:'linear-gradient(120deg, var(--accent-bg), transparent 60%), var(--surface2)' }}>
          <div className="icon-tile"><Icon name="bot" size={20} /></div>
          <div style={{ flex:'1 1 260px' }}>
            <div style={{ fontWeight:600, fontSize:'.9375rem', marginBottom:'.15rem' }}>Let AlgoBot trade for you</div>
            <div style={{ color:'var(--text2)', fontSize:'.8125rem' }}>Real market signals, executed automatically on the real exchange — no screen-watching required.</div>
          </div>
          <Link href="/algobot" className="btn btn-secondary" style={{ flexShrink:0 }}>Learn more <Icon name="arrow" size={15} /></Link>
        </div>
      )}

      {/* Open Trades */}
      <div className="card" style={{ marginBottom:'1.25rem', padding:0, overflow:'hidden' }}>
        <div className="card-head">
          <span className="section-title">Open positions <span className="badge badge-neutral">{openTrades.length}</span></span>
          <span style={{ fontSize:'.75rem', color:'var(--text3)' }}>Auto-refreshes every 30s</span>
        </div>
        {loading ? (
          <div className="empty-state"><div className="spinner" style={{ margin:'0 auto .75rem' }} />Loading positions...</div>
        ) : openTrades.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon"><Icon name="inbox" size={20} /></div>
            No open positions. <Link href="/trade" style={{ color:'var(--accent)', fontWeight:600 }}>Open a trade</Link>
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
                    <td data-label="Leverage"><span className="badge badge-neutral">{trade.leverage}x</span></td>
                    <td data-label="Entry Price" className="mono">${(trade.entryPrice||0).toFixed(4)}</td>
                    <td data-label="Current" className="mono">${(trade.currentPrice||0).toFixed(4)}</td>
                    <td data-label="P&L" className="mono" style={{ color: tone(trade.pnl || 0), fontWeight:600 }}>
                      {signed(trade.pnl || 0)}
                    </td>
                    <td data-label="P&L %" className="mono" style={{ color: tone(trade.pnlPercent || 0) }}>
                      {(trade.pnlPercent||0) >= 0 ? '+' : ''}{(trade.pnlPercent||0).toFixed(2)}%
                    </td>
                    <td data-label="" className="rt-action">
                      <button className="btn btn-danger btn-sm"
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
      <div className="grid-3 grid-stack">
        {[
          { href:'/wallet', icon:'wallet', title:'Deposit USDT', sub:'Fund your account' },
          { href:'/history', icon:'list', title:'Trade History', sub:`${stats.totalTrades||0} trades closed` },
          { href:'/settings', icon:'sliders', title:'Settings & KYC', sub:'Profile & verification' },
        ].map(card => (
          <Link key={card.href} href={card.href} className="card link-card">
            <div className="icon-tile"><Icon name={card.icon} size={19} /></div>
            <div style={{ minWidth:0 }}>
              <div style={{ fontWeight:600, fontSize:'.9rem' }}>{card.title}</div>
              <div style={{ fontSize:'.78rem', color:'var(--text2)', marginTop:'.1rem' }}>{card.sub}</div>
            </div>
            <span className="chev"><Icon name="arrow" size={16} /></span>
          </Link>
        ))}
      </div>
    </>
  );
}
