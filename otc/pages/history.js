import { useState, useEffect } from 'react';
import Head from 'next/head';
import Icon from '../components/Icon';

const CLOSE_REASONS = {
  manual: 'Manual',
  stop_loss: 'Stop loss',
  take_profit: 'Take profit',
  stop_out: 'Stop-out',
  liquidation: 'Liquidated',
  insufficient_balance_overnight_fee: 'Fee close',
  bot_signal_flip: 'Bot',
};

export default function History({ walletAddress, walletConnected, onConnect }) {
  const [trades, setTrades] = useState([]);
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!walletAddress) { setLoading(false); return; }
    fetch(`/api/dashboard?wallet=${walletAddress}`).then(r => r.json()).then(d => {
      setTrades(d.closedTrades || []);
      setStats(d.stats || {});
      setLoading(false);
    }).catch(() => setLoading(false));
  }, [walletAddress]);

  if (!walletConnected) {
    return (
      <div className="gate">
        <div className="empty-state">
          <div className="empty-icon"><Icon name="list" size={22} /></div>
          <div className="empty-title">Sign up to view history</div>
          Every closed trade, with entry, exit and P&L
          <div><button className="btn btn-primary" onClick={onConnect}>Sign Up</button></div>
        </div>
      </div>
    );
  }

  return (
    <>
      <Head><title>History | Bitget FX Markets</title></Head>

      <div className="page-head">
        <div>
          <h1 className="page-title">Trade History</h1>
          <div className="page-sub">All closed positions on your account</div>
        </div>
      </div>

      <div className="grid-4" style={{ marginBottom:'1.25rem' }}>
        {[
          { label:'Total trades', value: stats.totalTrades || 0 },
          { label:'Win rate', value: `${stats.winRate || 0}%` },
          { label:'Wins / Losses', value: `${stats.wins||0} / ${stats.losses||0}` },
          { label:'Total P&L', value: `${(stats.totalPnl||0) >= 0 ? '+' : '-'}$${Math.abs(stats.totalPnl||0).toFixed(2)}`, color: (stats.totalPnl||0) >= 0 ? 'var(--accent)' : 'var(--danger)' },
        ].map((s,i) => (
          <div className="card" key={i}>
            <div className="card-title">{s.label}</div>
            <div className="card-value" style={{ color: s.color }}>{s.value}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ padding:0, overflow:'hidden' }}>
        {loading ? (
          <div className="empty-state"><div className="spinner" style={{ margin:'0 auto .75rem' }} />Loading...</div>
        ) : trades.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon"><Icon name="inbox" size={20} /></div>
            No closed trades yet. Start trading to see your history here.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="rt">
              <thead>
                <tr><th>Date</th><th>Asset</th><th>Direction</th><th>Margin</th><th>Volume</th><th>Entry</th><th>Exit</th><th>P&L</th><th>Reason</th></tr>
              </thead>
              <tbody>
                {trades.map(t => (
                  <tr key={t._id}>
                    <td data-label="Date" className="muted" style={{ fontSize:'.78rem' }}>{new Date(t.closedAt || t.updatedAt).toLocaleString()}</td>
                    <td data-label="Asset"><strong>{t.symbol}</strong></td>
                    <td data-label="Direction"><span className={`badge ${t.direction==='buy' ? 'badge-green' : 'badge-red'}`}>{t.direction?.toUpperCase()}</span></td>
                    <td data-label="Margin" className="mono">${(t.amount||0).toFixed(2)}</td>
                    <td data-label="Volume"><span className="badge badge-neutral">{t.lots ? `${t.lots} lot` : `${t.leverage}x`}</span></td>
                    <td data-label="Entry" className="mono" style={{ fontSize:'.78rem' }}>${(t.entryPrice||0).toFixed(4)}</td>
                    <td data-label="Exit" className="mono" style={{ fontSize:'.78rem' }}>${(t.exitPrice||0).toFixed(4)}</td>
                    <td data-label="P&L" className="mono" style={{ fontWeight:600, color: (t.pnl||0) >= 0 ? 'var(--accent)' : 'var(--danger)' }}>
                      {(t.pnl||0) >= 0 ? '+' : '-'}${Math.abs(t.pnl||0).toFixed(2)}
                    </td>
                    <td data-label="Reason">{String(t.closeReason || '').startsWith('admin_')
                      ? <span className="badge badge-yellow">Admin</span>
                      : <span className="badge badge-neutral">{CLOSE_REASONS[t.closeReason] || 'Manual'}</span>}</td>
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
