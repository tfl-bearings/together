import { useState, useEffect } from 'react';
import Head from 'next/head';

const REASON_LABELS = {
  manual: 'Manual',
  stop_loss: 'Stop loss',
  take_profit: 'Take profit',
  liquidation: 'Liquidated',
  admin_force_close: 'Closed by admin (neutral)',
  admin_market_close: 'Closed by admin (market)',
  admin_emergency_close_all: 'Emergency close',
  insufficient_balance_overnight_fee: 'Closed — overnight fee',
  bot_signal_flip: 'Bot signal',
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
      <div style={{ display:'flex', alignItems:'center', justifyContent:'center', minHeight:'60vh' }}>
        <div style={{ textAlign:'center' }}>
          <div style={{ fontSize:'3rem', marginBottom:'1rem' }}>📋</div>
          <div style={{ fontWeight:600, marginBottom:'1rem' }}>Sign up to view history</div>
          <button className="btn btn-primary" onClick={onConnect}>Sign Up</button>
        </div>
      </div>
    );
  }

  return (
    <>
      <Head><title>History | SnipeXTrade</title></Head>

      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'1.5rem' }}>
        <div className="page-title">Trade History</div>
      </div>

      <div className="grid-4" style={{ marginBottom:'1.5rem' }}>
        {[
          { label:'Total Trades', value: stats.totalTrades || 0 },
          { label:'Win Rate', value: `${stats.winRate || 0}%` },
          { label:'Wins / Losses', value: `${stats.wins||0} / ${stats.losses||0}` },
          { label:'Total P&L', value: `${(stats.totalPnl||0) >= 0 ? '+' : ''}$${(stats.totalPnl||0).toFixed(2)}`, color: (stats.totalPnl||0) >= 0 ? '#00ffaa' : '#ff5050' },
          { label:'Overnight Fees Paid', value: `$${(stats.totalOvernightFees||0).toFixed(2)}`, color:'#ffaa00' },
        ].map((s,i) => (
          <div className="card" key={i}>
            <div className="card-title">{s.label}</div>
            <div style={{ fontSize:'1.4rem', fontWeight:700, color: s.color || '#fff' }}>{s.value}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ padding:0 }}>
        {loading ? (
          <div className="empty-state"><div className="spinner" style={{ margin:'0 auto .75rem' }} />Loading...</div>
        ) : trades.length === 0 ? (
          <div className="empty-state">
            <div style={{ fontSize:'2rem', marginBottom:'.5rem' }}>📭</div>
            No closed trades yet. Start trading to see your history here.
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Date</th><th>Asset</th><th>Direction</th><th>Margin</th><th>Leverage</th><th>Entry</th><th>Exit</th><th>P&L</th><th>Fees</th><th>Reason</th></tr>
              </thead>
              <tbody>
                {trades.map(t => (
                  <tr key={t._id}>
                    <td className="muted" style={{ fontSize:'.78rem' }}>{new Date(t.closedAt || t.updatedAt).toLocaleString()}</td>
                    <td><strong>{t.symbol}</strong></td>
                    <td><span className={`badge ${t.direction==='buy' ? 'badge-green' : 'badge-red'}`}>{t.direction?.toUpperCase()}</span></td>
                    <td className="mono">${(t.amount||0).toFixed(2)}</td>
                    <td><span className="badge badge-blue">{t.leverage}x</span></td>
                    <td className="mono" style={{ fontSize:'.78rem' }}>${(t.entryPrice||0).toFixed(4)}</td>
                    <td className="mono" style={{ fontSize:'.78rem' }}>${(t.exitPrice||0).toFixed(4)}</td>
                    <td className="mono" style={{ fontWeight:600, color: (t.pnl||0) >= 0 ? '#00ffaa' : '#ff5050' }}>
                      {(t.pnl||0) >= 0 ? '+' : ''}${(t.pnl||0).toFixed(2)}
                    </td>
                    <td className="mono muted" style={{ fontSize:'.75rem' }}>{(t.overnightFees||0) > 0 ? `-$${(t.overnightFees).toFixed(2)}` : '—'}</td>
                    <td className="muted" style={{ fontSize:'.75rem' }}>{REASON_LABELS[t.closeReason] || t.closeReason || 'Manual'}</td>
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
