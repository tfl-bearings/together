import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function Trades() {
  const [trades, setTrades] = useState([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('open');
  const [symbol, setSymbol] = useState('');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');

  const fetchTrades = async () => {
    setLoading(true);
    const params = new URLSearchParams({ status, ...(symbol && { symbol }) });
    const res = await fetch(`/api/trades?${params}`);
    const d = await res.json();
    setTrades(d.trades || []);
    setTotal(d.total || 0);
    setLoading(false);
  };

  useEffect(() => { fetchTrades(); }, [status, symbol]);

  const forceClose = async (tradeId) => {
    if (!confirm('Force close this trade at entry price (no P&L)?')) return;
    const res = await fetch('/api/trades', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action:'force_close', tradeId }) });
    const d = await res.json();
    setMsg(d.success ? '✓ Trade force closed' : `Error: ${d.error}`);
    fetchTrades();
    setTimeout(() => setMsg(''), 4000);
  };

  const totalExposure = trades.filter(t => t.status==='open').reduce((s,t) => s + (t.exposure||0), 0);

  return (
    <>
      <Head><title>Trades | SnipeXTrade Admin</title></Head>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'1.5rem', flexWrap:'wrap', gap:'1rem' }}>
        <div className="page-title" style={{ marginBottom:0 }}>Trades <span style={{ color:'rgba(255,255,255,0.3)', fontSize:'1rem', fontWeight:400 }}>({total})</span></div>
        <div style={{ display:'flex', gap:'.75rem', flexWrap:'wrap' }}>
          <select className="input" style={{ width:'auto' }} value={status} onChange={e => setStatus(e.target.value)}>
            <option value="open">Open</option>
            <option value="closed">Closed</option>
          </select>
          <input className="input" placeholder="Filter by symbol..." value={symbol} onChange={e => setSymbol(e.target.value)} style={{ width:160 }} />
        </div>
      </div>

      {msg && <div style={{ background: msg.startsWith('Error')?'rgba(255,80,80,0.06)':'rgba(0,255,170,0.06)', border:`1px solid ${msg.startsWith('Error')?'rgba(255,80,80,0.2)':'rgba(0,255,170,0.2)'}`, borderRadius:8, padding:'.65rem 1rem', marginBottom:'1rem', fontSize:'.82rem', color: msg.startsWith('Error')?'#ff5050':'#00ffaa' }}>{msg}</div>}

      {status === 'open' && (
        <div className="card" style={{ marginBottom:'1rem', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
          <span style={{ fontSize:'.85rem' }}>Total Open Exposure: <strong style={{ color:'#ffaa00' }}>${totalExposure.toFixed(2)}</strong></span>
          <span className="muted" style={{ fontSize:'.78rem' }}>Auto-refreshes every 30s</span>
        </div>
      )}

      <div className="card" style={{ padding:0 }}>
        {loading ? <div className="empty-state"><div className="spinner" style={{ margin:'0 auto .75rem' }} />Loading...</div> :
        trades.length === 0 ? <div className="empty-state">No {status} trades</div> : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Wallet</th><th>Asset</th><th>Direction</th>
                  <th>Margin</th><th>Leverage</th><th>Exposure</th>
                  <th>Entry Price</th>
                  {status==='closed' && <><th>Exit Price</th><th>P&L</th><th>Reason</th></>}
                  <th>Time</th>
                  {status==='open' && <th></th>}
                </tr>
              </thead>
              <tbody>
                {trades.map(t => (
                  <tr key={t._id}>
                    <td className="mono muted" style={{ fontSize:'.72rem' }}>{t.walletAddress?.slice(0,8)}...</td>
                    <td><strong>{t.symbol}</strong></td>
                    <td><span className={`badge ${t.direction==='buy'?'badge-green':'badge-red'}`}>{t.direction?.toUpperCase()}</span></td>
                    <td className="mono">${(t.amount||0).toFixed(2)}</td>
                    <td><span className="badge badge-blue">{t.leverage}x</span></td>
                    <td className="mono">${(t.exposure||0).toFixed(2)}</td>
                    <td className="mono" style={{ fontSize:'.78rem' }}>${(t.entryPrice||0).toFixed(4)}</td>
                    {status==='closed' && <>
                      <td className="mono" style={{ fontSize:'.78rem' }}>${(t.exitPrice||0).toFixed(4)}</td>
                      <td className="mono" style={{ color:(t.pnl||0)>=0?'#00ffaa':'#ff5050', fontWeight:600 }}>{(t.pnl||0)>=0?'+':''}${(t.pnl||0).toFixed(2)}</td>
                      <td className="muted" style={{ fontSize:'.72rem' }}>{t.closeReason==='admin_force_close'?'⚠ Admin':'Manual'}</td>
                    </>}
                    <td className="muted" style={{ fontSize:'.72rem' }}>{new Date(t.openedAt||t.closedAt).toLocaleString()}</td>
                    {status==='open' && <td><button className="btn btn-danger btn-sm" onClick={() => forceClose(t._id)}>Force Close</button></td>}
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
