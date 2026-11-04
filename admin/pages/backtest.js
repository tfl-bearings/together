import { useState } from 'react';
import Head from 'next/head';

const SYMBOLS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP'];

export default function Backtest() {
  const [symbol, setSymbol] = useState('BTC');
  const [lookbackDays, setLookbackDays] = useState(200);
  const [startingBalance, setStartingBalance] = useState(1000);
  const [positionSizePercent, setPositionSizePercent] = useState(10);
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.6);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const run = async () => {
    setLoading(true); setError(''); setResult(null);
    try {
      const res = await fetch('/api/backtest', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol, lookbackDays: parseInt(lookbackDays), startingBalance: parseFloat(startingBalance), positionSizePercent: parseFloat(positionSizePercent), confidenceThreshold: parseFloat(confidenceThreshold) }),
      });
      const d = await res.json();
      if (d.error) setError(d.error); else setResult(d);
    } catch (e) { setError('Network error.'); }
    setLoading(false);
  };

  return (
    <>
      <Head><title>Backtest | Bitway FX Markets Admin</title></Head>
      <div className="page-title">AlgoBot Backtest</div>
      <p style={{ color:'rgba(255,255,255,0.45)', fontSize:'.85rem', marginBottom:'1.5rem', maxWidth:640 }}>
        Runs the exact signal logic AlgoBot uses for real trades against real historical prices. No funds move — this is analysis only, admin-only, never shown to users. The honest answer to "is this strategy good" lives here, not in marketing copy.
      </p>

      <div className="card" style={{ maxWidth:560, marginBottom:'1.5rem' }}>
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(150px, 1fr))', gap:'1rem', marginBottom:'1rem' }}>
          <div>
            <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.4)', marginBottom:'.3rem' }}>Symbol</div>
            <select className="input" value={symbol} onChange={e => setSymbol(e.target.value)}>
              {SYMBOLS.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.4)', marginBottom:'.3rem' }}>Lookback (days)</div>
            <input className="input" type="number" value={lookbackDays} onChange={e => setLookbackDays(e.target.value)} />
          </div>
          <div>
            <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.4)', marginBottom:'.3rem' }}>Starting balance (virtual, USDT)</div>
            <input className="input" type="number" value={startingBalance} onChange={e => setStartingBalance(e.target.value)} />
          </div>
          <div>
            <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.4)', marginBottom:'.3rem' }}>Position size %</div>
            <input className="input" type="number" value={positionSizePercent} onChange={e => setPositionSizePercent(e.target.value)} />
          </div>
          <div>
            <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.4)', marginBottom:'.3rem' }}>Confidence threshold (0-1)</div>
            <input className="input" type="number" step="0.05" value={confidenceThreshold} onChange={e => setConfidenceThreshold(e.target.value)} />
          </div>
        </div>
        <button className="btn btn-primary" style={{ width:'100%', justifyContent:'center' }} disabled={loading} onClick={run}>
          {loading ? 'Running against real historical data...' : 'Run Backtest'}
        </button>
      </div>

      {error && <div style={{ background:'rgba(255,80,80,0.06)', border:'1px solid rgba(255,80,80,0.2)', borderRadius:8, padding:'.85rem 1rem', marginBottom:'1.5rem', color:'#ff5050', fontSize:'.85rem', maxWidth:560 }}>⚠ {error}</div>}

      {result && (
        <>
          <div className="grid-4" style={{ marginBottom:'1.5rem', maxWidth:900 }}>
            <div className="card">
              <div className="card-title">Total Return</div>
              <div className={`card-value ${result.totalReturnPercent >= 0 ? 'green' : 'red'}`}>{result.totalReturnPercent >= 0 ? '+' : ''}{result.totalReturnPercent}%</div>
            </div>
            <div className="card">
              <div className="card-title">Win Rate</div>
              <div className="card-value">{result.winRate}%</div>
            </div>
            <div className="card">
              <div className="card-title">Max Drawdown</div>
              <div className="card-value red">-{result.maxDrawdownPercent}%</div>
            </div>
            <div className="card">
              <div className="card-title">Total Trades</div>
              <div className="card-value">{result.totalTrades}</div>
            </div>
          </div>

          <div className="card" style={{ maxWidth:900, marginBottom:'1.5rem' }}>
            <div style={{ display:'flex', gap:'2rem', flexWrap:'wrap', fontSize:'.85rem' }}>
              <div><span className="muted">Starting balance:</span> <strong className="mono">${result.startingBalance}</strong></div>
              <div><span className="muted">Final balance:</span> <strong className="mono">${result.finalBalance}</strong></div>
              <div><span className="muted">Avg win:</span> <strong className="mono green">+${result.avgWin}</strong></div>
              <div><span className="muted">Avg loss:</span> <strong className="mono red">${result.avgLoss}</strong></div>
              <div><span className="muted">Days tested:</span> <strong>{result.lookbackDays}</strong></div>
              {result.stillOpenAtEnd && <div style={{ color:'#ffaa00' }}>⚠ Position still open at end of test period (marked to last price)</div>}
            </div>
          </div>

          <div className="card" style={{ padding:0, maxWidth:900, overflow:'hidden' }}>
            <div style={{ padding:'1rem 1.25rem', fontWeight:700, fontSize:'.9rem', borderBottom:'1px solid rgba(255,255,255,0.06)' }}>Trade Log</div>
            <div className="table-wrap" style={{ maxHeight:400, overflowY:'auto' }}>
              <table>
                <thead><tr><th>Date</th><th>Action</th><th>Direction</th><th>Price</th><th>P&L</th></tr></thead>
                <tbody>
                  {result.trades.length === 0 ? (
                    <tr><td colSpan={5}><div className="empty-state">No trades triggered in this period.</div></td></tr>
                  ) : result.trades.map((t, i) => (
                    <tr key={i}>
                      <td className="mono">{t.date}</td>
                      <td style={{ textTransform:'capitalize' }}>{t.action}</td>
                      <td className={t.direction === 'buy' ? 'green' : 'red'} style={{ textTransform:'uppercase', fontSize:'.75rem', fontWeight:700 }}>{t.direction}</td>
                      <td className="mono">${t.action === 'open' ? t.entryPrice : t.exitPrice}</td>
                      <td className={`mono ${t.pnl > 0 ? 'green' : t.pnl < 0 ? 'red' : ''}`}>{t.pnl !== undefined ? (t.pnl >= 0 ? '+' : '') + '$' + t.pnl : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  );
}
