import { useState, useEffect, useCallback } from 'react';
import Head from 'next/head';

const CATEGORIES = ['All', 'Crypto', 'Metals', 'Stocks'];
const LEVERAGES = [1, 2, 5, 10];

export default function TradePage({ walletAddress, walletConnected, onConnect }) {
  const [assets, setAssets] = useState({});
  const [selected, setSelected] = useState('BTC');
  const [category, setCategory] = useState('All');
  const [direction, setDirection] = useState('buy');
  const [amount, setAmount] = useState('');
  const [leverage, setLeverage] = useState(1);
  const [balance, setBalance] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const fetchPrices = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/prices');
      const data = await res.json();
      if (data.assets) setAssets(data.assets);
    } catch (_) {}
    setRefreshing(false);
  }, []);

  const fetchBalance = useCallback(async () => {
    if (!walletAddress) return;
    try {
      const res = await fetch(`/api/dashboard?wallet=${walletAddress}`);
      const data = await res.json();
      if (data.balance !== undefined) setBalance(data.balance);
    } catch (_) {}
  }, [walletAddress]);

  useEffect(() => {
    fetchPrices();
    fetchBalance();
    const interval = setInterval(fetchPrices, 30000);
    return () => clearInterval(interval);
  }, [fetchPrices, fetchBalance]);

  const asset = assets[selected];
  const price = asset?.price || 0;
  const spread = price * 0.003;
  const displayPrice = direction === 'buy' ? price + spread : price - spread;
  const exposure = parseFloat(amount || 0) * leverage;
  const estimatedPnl1Pct = exposure * 0.01;

  const filtered = Object.entries(assets).filter(([, a]) =>
    category === 'All' || a.category === category.toLowerCase()
  );

  const openTrade = async () => {
    if (!walletConnected) { onConnect(); return; }
    if (!amount || parseFloat(amount) <= 0) { setError('Enter an amount'); return; }
    setLoading(true); setError(''); setSuccess('');
    try {
      const res = await fetch('/api/open-trade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddress, symbol: selected, direction, amount: parseFloat(amount), leverage }),
      });
      const data = await res.json();
      if (data.success) {
        setSuccess(`${direction.toUpperCase()} ${selected} opened at $${data.entryPrice?.toFixed(4)} ✓`);
        setAmount('');
        fetchBalance();
        setTimeout(() => setSuccess(''), 5000);
      } else {
        setError(data.error || 'Trade failed');
      }
    } catch (e) { setError('Network error. Please try again.'); }
    setLoading(false);
  };

  return (
    <>
      <Head><title>Trade | SnipeXTrade</title></Head>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'1.5rem', flexWrap:'wrap', gap:'1rem' }}>
        <div>
          <div className="page-title">Trade</div>
          <div style={{ color:'rgba(255,255,255,0.4)', fontSize:'.82rem', marginTop:'.2rem' }}>OTC market — trade crypto, metals & stocks with USDT</div>
        </div>
        <div style={{ display:'flex', alignItems:'center', gap:'.75rem' }}>
          {walletConnected && (
            <div style={{ background:'rgba(0,255,170,0.06)', border:'1px solid rgba(0,255,170,0.15)', borderRadius:8, padding:'.4rem .85rem', fontSize:'.82rem' }}>
              Balance: <strong style={{ color:'#00ffaa' }}>${balance.toFixed(2)} USDT</strong>
            </div>
          )}
          <button className="btn btn-secondary" onClick={fetchPrices} style={{ fontSize:'.78rem', padding:'.4rem .8rem' }}>
            {refreshing ? '⟳' : '↻'} Refresh
          </button>
        </div>
      </div>

      <div style={{ display:'grid', gridTemplateColumns:'1fr 360px', gap:'1.5rem', alignItems:'start' }}>

        {/* Asset list */}
        <div>
          {/* Category filter */}
          <div style={{ display:'flex', gap:'.5rem', marginBottom:'1rem', flexWrap:'wrap' }}>
            {CATEGORIES.map(c => (
              <button key={c} onClick={() => setCategory(c)}
                style={{ padding:'.35rem .85rem', borderRadius:20, border:'1px solid', fontSize:'.78rem', fontWeight:600, cursor:'pointer', fontFamily:'inherit',
                  background: category===c ? 'rgba(0,255,170,0.12)' : 'transparent',
                  borderColor: category===c ? 'rgba(0,255,170,0.4)' : 'rgba(255,255,255,0.1)',
                  color: category===c ? '#00ffaa' : 'rgba(255,255,255,0.5)' }}>
                {c}
              </button>
            ))}
          </div>

          <div className="card" style={{ padding:0, overflow:'hidden' }}>
            <table style={{ width:'100%', borderCollapse:'collapse', fontSize:'.84rem' }}>
              <thead>
                <tr>
                  <th>Asset</th>
                  <th>Price</th>
                  <th>24h Change</th>
                  <th>Spread</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr><td colSpan={5}><div className="empty-state">Loading prices...</div></td></tr>
                ) : filtered.map(([symbol, a]) => (
                  <tr key={symbol} onClick={() => setSelected(symbol)} style={{ cursor:'pointer', background: selected===symbol ? 'rgba(0,255,170,0.04)' : '' }}>
                    <td>
                      <div style={{ display:'flex', alignItems:'center', gap:'.6rem' }}>
                        <span style={{ fontSize:'1.2rem' }}>{a.icon}</span>
                        <div>
                          <div style={{ fontWeight:600 }}>{a.symbol}</div>
                          <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.35)' }}>{a.name}</div>
                        </div>
                      </div>
                    </td>
                    <td style={{ fontFamily:'monospace', fontWeight:600 }}>
                      ${a.price < 0.01 ? a.price.toFixed(6) : a.price < 1 ? a.price.toFixed(4) : a.price.toLocaleString('en-US', { minimumFractionDigits:2, maximumFractionDigits:2 })}
                    </td>
                    <td>
                      <span style={{ color: (a.change24h||0) >= 0 ? '#00ffaa' : '#ff5050', fontWeight:600 }}>
                        {(a.change24h||0) >= 0 ? '+' : ''}{(a.change24h||0).toFixed(2)}%
                      </span>
                    </td>
                    <td style={{ color:'rgba(255,255,255,0.35)', fontSize:'.78rem' }}>0.3%</td>
                    <td>
                      {selected === symbol && <span style={{ color:'#00ffaa', fontSize:'.75rem' }}>● Selected</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Trade panel */}
        <div style={{ position:'sticky', top:'80px' }}>
          <div className="card">
            {/* Asset header */}
            <div style={{ display:'flex', alignItems:'center', gap:'.75rem', marginBottom:'1.25rem', paddingBottom:'1rem', borderBottom:'1px solid rgba(255,255,255,0.06)' }}>
              <span style={{ fontSize:'1.8rem' }}>{asset?.icon || '📈'}</span>
              <div>
                <div style={{ fontWeight:700, fontSize:'1rem' }}>{asset?.name || selected}</div>
                <div style={{ fontFamily:'monospace', fontSize:'1.1rem', fontWeight:700, color:'#00ffaa' }}>
                  ${price < 1 ? price.toFixed(4) : price.toLocaleString('en-US', {minimumFractionDigits:2, maximumFractionDigits:2})}
                </div>
              </div>
              <div style={{ marginLeft:'auto', textAlign:'right' }}>
                <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.35)' }}>24h</div>
                <div style={{ fontWeight:600, color: (asset?.change24h||0) >= 0 ? '#00ffaa' : '#ff5050' }}>
                  {(asset?.change24h||0) >= 0 ? '+' : ''}{(asset?.change24h||0).toFixed(2)}%
                </div>
              </div>
            </div>

            {/* Buy / Sell toggle */}
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'.5rem', marginBottom:'1.25rem' }}>
              <button className={`btn ${direction==='buy' ? 'btn-buy' : 'btn-secondary'} btn-full`} onClick={() => setDirection('buy')}>
                ▲ BUY
              </button>
              <button className={`btn ${direction==='sell' ? 'btn-sell' : 'btn-secondary'} btn-full`} onClick={() => setDirection('sell')}>
                ▼ SELL
              </button>
            </div>

            {/* Amount */}
            <div style={{ marginBottom:'1rem' }}>
              <div className="input-label">Amount (USDT)</div>
              <input className="input" type="number" placeholder="Min $10" value={amount} onChange={e => setAmount(e.target.value)} min="10" />
              {walletConnected && (
                <div style={{ display:'flex', gap:'.4rem', marginTop:'.4rem' }}>
                  {[25, 50, 75, 100].map(pct => (
                    <button key={pct} onClick={() => setAmount(((balance * pct) / 100).toFixed(2))}
                      style={{ flex:1, padding:'.2rem', background:'rgba(255,255,255,0.04)', border:'1px solid rgba(255,255,255,0.08)', borderRadius:6, color:'rgba(255,255,255,0.5)', fontSize:'.7rem', cursor:'pointer', fontFamily:'inherit' }}>
                      {pct}%
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Leverage */}
            <div style={{ marginBottom:'1.25rem' }}>
              <div className="input-label">Leverage</div>
              <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:'.4rem' }}>
                {LEVERAGES.map(l => (
                  <button key={l} onClick={() => setLeverage(l)}
                    style={{ padding:'.4rem', borderRadius:8, border:'1px solid', cursor:'pointer', fontFamily:'inherit', fontWeight:700, fontSize:'.82rem',
                      background: leverage===l ? 'rgba(0,212,255,0.1)' : 'rgba(255,255,255,0.03)',
                      borderColor: leverage===l ? 'rgba(0,212,255,0.4)' : 'rgba(255,255,255,0.08)',
                      color: leverage===l ? '#00d4ff' : 'rgba(255,255,255,0.5)' }}>
                    {l}x
                  </button>
                ))}
              </div>
            </div>

            {/* Trade summary */}
            {amount && parseFloat(amount) > 0 && (
              <div style={{ background:'rgba(255,255,255,0.02)', border:'1px solid rgba(255,255,255,0.06)', borderRadius:8, padding:'.85rem', marginBottom:'1rem', fontSize:'.8rem' }}>
                <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.4rem' }}>
                  <span className="muted">Entry price</span>
                  <span style={{ fontFamily:'monospace' }}>${displayPrice < 1 ? displayPrice.toFixed(4) : displayPrice.toFixed(2)}</span>
                </div>
                <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.4rem' }}>
                  <span className="muted">Margin</span>
                  <span>${parseFloat(amount).toFixed(2)} USDT</span>
                </div>
                <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.4rem' }}>
                  <span className="muted">Exposure</span>
                  <span>${exposure.toFixed(2)} USDT</span>
                </div>
                <div style={{ display:'flex', justifyContent:'space-between', paddingTop:'.4rem', borderTop:'1px solid rgba(255,255,255,0.06)' }}>
                  <span className="muted">Est. P&L per 1%</span>
                  <span style={{ color:'#00ffaa' }}>+${estimatedPnl1Pct.toFixed(2)}</span>
                </div>
              </div>
            )}

            {error && (
              <div style={{ background:'rgba(255,80,80,0.06)', border:'1px solid rgba(255,80,80,0.2)', borderRadius:8, padding:'.65rem .9rem', marginBottom:'.85rem', fontSize:'.8rem', color:'#ff5050' }}>
                ⚠ {error}
              </div>
            )}
            {success && (
              <div style={{ background:'rgba(0,255,170,0.06)', border:'1px solid rgba(0,255,170,0.2)', borderRadius:8, padding:'.65rem .9rem', marginBottom:'.85rem', fontSize:'.8rem', color:'#00ffaa' }}>
                ✓ {success}
              </div>
            )}

            <button className={`btn ${direction==='buy' ? 'btn-buy' : 'btn-sell'} btn-full`}
              onClick={openTrade} disabled={loading}>
              {loading ? <><span className="spinner" style={{width:14,height:14}} /> Opening...</>
                : walletConnected ? `${direction === 'buy' ? '▲ BUY' : '▼ SELL'} ${selected}`
                : 'Connect Wallet to Trade'}
            </button>

            <div style={{ marginTop:'.75rem', fontSize:'.72rem', color:'rgba(255,255,255,0.25)', textAlign:'center', lineHeight:'1.5' }}>
              Spread: 0.3% | OTC market — prices sourced from live feeds
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
