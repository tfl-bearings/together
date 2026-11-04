import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function Revenue() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/revenue').then(r => r.json()).then(d => { setData(d); setLoading(false); });
  }, []);

  const fmt = (n) => `$${(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  if (loading) return <div className="empty-state">Loading...</div>;

  return (
    <>
      <Head><title>Revenue | Bitway FX Markets Admin</title></Head>
      <div className="page-title">Revenue</div>
      <p style={{ color:'rgba(255,255,255,0.45)', fontSize:'.85rem', marginBottom:'1.5rem', maxWidth:640 }}>
        What your liquidity actually earned — internal trade outcomes, fees, and subscriptions. AlgoBot's real-exchange trades are excluded from the trading P&L below on purpose: those settle against the real market, not your pool, so they were never yours to count here.
      </p>

      <div className="grid-4" style={{ marginBottom:'1.5rem' }}>
        <div className="card">
          <div className="card-title">Grand Total</div>
          <div className={`card-value ${data.grandTotal >= 0 ? 'green' : 'red'}`}>{fmt(data.grandTotal)}</div>
        </div>
        <div className="card">
          <div className="card-title">Internal Trading P&L</div>
          <div className={`card-value ${data.trading.allTime >= 0 ? 'green' : 'red'}`}>{fmt(data.trading.allTime)}</div>
          <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.35)', marginTop:'.3rem' }}>{data.trading.allTimeCount} closed trades</div>
        </div>
        <div className="card">
          <div className="card-title">Overnight Fees</div>
          <div className="card-value green">{fmt(data.overnightFees)}</div>
        </div>
        <div className="card">
          <div className="card-title">Withdrawal Fees</div>
          <div className="card-value green">{fmt(data.withdrawalFees)}</div>
        </div>
      </div>

      <div className="grid-3" style={{ marginBottom:'1.5rem' }}>
        <div className="card">
          <div className="card-title">Trading P&L — Today</div>
          <div className={`card-value ${data.trading.today >= 0 ? 'green' : 'red'}`}>{fmt(data.trading.today)}</div>
          <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.35)', marginTop:'.3rem' }}>{data.trading.todayCount} trades closed today</div>
        </div>
        <div className="card">
          <div className="card-title">Trading P&L — Last 7 Days</div>
          <div className={`card-value ${data.trading.last7Days >= 0 ? 'green' : 'red'}`}>{fmt(data.trading.last7Days)}</div>
          <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.35)', marginTop:'.3rem' }}>{data.trading.last7DaysCount} trades</div>
        </div>
        <div className="card">
          <div className="card-title">AlgoBot Subscriptions</div>
          <div className="card-value green">{fmt(data.algoBotSubscriptions.total)}</div>
          <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.35)', marginTop:'.3rem' }}>{data.algoBotSubscriptions.count} payments</div>
        </div>
      </div>

      <div className="card" style={{ padding:0, overflow:'hidden' }}>
        <div style={{ padding:'1rem 1.25rem', fontWeight:700, fontSize:'.9rem', borderBottom:'1px solid rgba(255,255,255,0.06)' }}>
          Internal Trading P&L by Asset
        </div>
        {data.trading.bySymbol.length === 0 ? (
          <div className="empty-state">No closed internal trades yet.</div>
        ) : (
          <table>
            <thead><tr><th>Asset</th><th>Trades Closed</th><th>House P&L</th></tr></thead>
            <tbody>
              {data.trading.bySymbol.map(s => (
                <tr key={s.symbol}>
                  <td style={{ fontWeight:600 }}>{s.symbol}</td>
                  <td>{s.count}</td>
                  <td className={s.revenue >= 0 ? 'green' : 'red'} style={{ fontWeight:700 }}>{fmt(s.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div style={{ marginTop:'1rem', fontSize:'.72rem', color:'rgba(255,255,255,0.3)' }}>
        Positive "House P&L" means users lost more than they won on internal trades — negative means they won more. Spread is already baked into these numbers, not counted separately (it's part of every entry/exit price, so adding it again would double-count).
      </div>
    </>
  );
}
