import { useState, useEffect } from 'react';
import Head from 'next/head';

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
            <table className="rt">
              <thead>
                <tr><th>Date</th><th>Asset</th><th>Direction</th><th>Margin</th><th>Leverage</th><th>Entry</th><th>Exit</th><th>P&L</th><th>Reason</th></tr>
              </thead>
              <tbody>
                {trades.map(t => (
                  <tr key={t._id}>
                    <td data-label="Date" className="muted" style={{ fontSize:'.78rem' }}>{new Date(t.closedAt || t.updatedAt).toLocaleString()}</td>
                    <td data-label="Asset"><strong>{t.symbol}</strong></td>
                    <td data-label="Direction"><span className={`badge ${t.direction==='buy' ? 'badge-green' : 'badge-red'}`}>{t.direction?.toUpperCase()}</span></td>
                    <td data-label="Margin" className="mono">${(t.amount||0).toFixed(2)}</td>
                    <td data-label="Leverage"><span className="badge badge-blue">{t.leverage}x</span></td>
                    <td data-label="Entry" className="mono" style={{ fontSize:'.78rem' }}>${(t.entryPrice||0).toFixed(4)}</td>
                    <td data-label="Exit" className="mono" style={{ fontSize:'.78rem' }}>${(t.exitPrice||0).toFixed(4)}</td>
                    <td data-label="P&L" className="mono" style={{ fontWeight:600, color: (t.pnl||0) >= 0 ? '#00ffaa' : '#ff5050' }}>
                      {(t.pnl||0) >= 0 ? '+' : ''}${(t.pnl||0).toFixed(2)}
                    </td>
                    <td data-label="Reason" className="muted" style={{ fontSize:'.75rem' }}>{t.closeReason === 'admin_force_close' ? '⚠ Admin' : 'Manual'}</td>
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
