import { useState, useEffect, useCallback, useRef } from 'react';
import Head from 'next/head';
import { ChartToolsStyles, DrawingToolbar, DrawingCanvas, useDrawings } from '../components/ChartDrawingTools';
import { PALETTE, intervalToSeconds } from '../lib/chartDrawings';
import { chartStreamUrl, isChartable } from '../lib/chartSources';

const CATEGORIES = ['All', 'Crypto', 'Metals', 'Stocks'];
const BRANDFETCH_CLIENT_ID = process.env.NEXT_PUBLIC_BRANDFETCH_CLIENT_ID || '';
const TIMEFRAMES = ['1m', '5m', '15m', '30m', '1h', '4h', '1d']; // real Binance intervals

// Real candlestick chart. Historical candles come from our own cached mirror
// of Binance's real data (see fetch-candles.js). The CURRENT candle updates
// live via a direct WebSocket connection straight to Binance's public stream
// — free, no key — so the chart actually moves in real time instead of only
// jumping when the cron refreshes. Only crypto has this so far.
function PriceChart({ symbol, category, trades = [], onLivePrice }) {
  const containerRef = useRef(null);
  const chartRef = useRef(null);
  const seriesRef = useRef(null);
  const wsRef = useRef(null);
  const priceLinesRef = useRef([]);
  const [interval, setInterval_] = useState('15m');
  const [status, setStatus] = useState('loading'); // loading | ok | unavailable | error

  // Drawing tools (see components/ChartDrawingTools.js)
  const timesRef = useRef([]); // candle open-times, so drawings can be placed in time/price space
  const { drawings, add: addDrawing, remove: removeDrawing, undo: undoDrawing, clear: clearDrawings } = useDrawings(symbol);
  const [tool, setTool] = useState('cursor');
  const [drawColor, setDrawColor] = useState(PALETTE[0]);
  useEffect(() => { setTool('cursor'); }, [symbol, interval]);

  useEffect(() => {
    if (!isChartable(category)) { setStatus('unavailable'); return; }
    let cancelled = false;

    (async () => {
      setStatus('loading');
      try {
        const { createChart, ColorType, LineStyle } = await import('lightweight-charts');
        const res = await fetch(`/api/candles?symbol=${symbol}&interval=${interval}`);
        const data = await res.json();
        if (cancelled) return;

        if (!data.available || !data.candles?.length) { setStatus('unavailable'); return; }

        if (chartRef.current) { chartRef.current.remove(); chartRef.current = null; }
        if (!containerRef.current) return;

        const styles = getComputedStyle(document.documentElement);
        const textColor = styles.getPropertyValue('--text2').trim() || '#8A93A6';
        const gridColor = styles.getPropertyValue('--border').trim() || '#242C3B';
        const accent = styles.getPropertyValue('--accent').trim() || '#00C2A8';
        const danger = styles.getPropertyValue('--danger').trim() || '#FF5470';

        const chart = createChart(containerRef.current, {
          layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor },
          grid: { vertLines: { color: gridColor }, horzLines: { color: gridColor } },
          autoSize: true, // follows its container (rotation, sidebar, keyboard); height comes from .chart-box
          handleScroll: { vertTouchDrag: false }, // vertical swipes scroll the page instead of getting trapped by the chart
          timeScale: { borderColor: gridColor },
          rightPriceScale: { borderColor: gridColor },
        });
        const series = chart.addCandlestickSeries({
          upColor: accent, downColor: danger, borderVisible: false,
          wickUpColor: accent, wickDownColor: danger,
        });
        series.setData(data.candles);
        timesRef.current = data.candles.map(c => c.time);
        chart.timeScale().fitContent();

        chartRef.current = chart;
        seriesRef.current = series;

        // Live tick — direct to Binance's free public WebSocket, updates just
        // the current forming candle in real time between cron refreshes.
        const ws = new WebSocket(chartStreamUrl(symbol, category, interval));
        ws.onmessage = (msg) => {
          try {
            const payload = JSON.parse(msg.data);
            const k = payload.k;
            if (!k || !seriesRef.current) return;
            seriesRef.current.update({
              time: Math.floor(k.t / 1000),
              open: parseFloat(k.o), high: parseFloat(k.h), low: parseFloat(k.l), close: parseFloat(k.c),
            });
            const barTime = Math.floor(k.t / 1000);
            const ts = timesRef.current;
            if (!ts.length || barTime > ts[ts.length - 1]) ts.push(barTime);
            // Feed the same live price up to the trade ticket — this is
            // exactly what was missing: the header/ticket price was on a
            // 30s poll while the chart updated in real time, so what you
            // saw when clicking Buy/Sell wasn't what you'd actually get.
            if (onLivePrice) onLivePrice(parseFloat(k.c));
          } catch (_) {}
        };
        wsRef.current = ws;

        setStatus('ok');
      } catch (e) {
        console.error('[chart]', e);
        if (!cancelled) setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
      if (wsRef.current) { wsRef.current.close(); wsRef.current = null; }
      if (chartRef.current) { chartRef.current.remove(); chartRef.current = null; }
    };
  }, [symbol, category, interval]);

  // Draws a horizontal dashed line at entry price for every OPEN trade only —
  // closed trades draw nothing at all, so nothing lingers on the chart after
  // you close a position. Green for buy, red for sell, label is just
  // direction + size + live P&L — no price shown in the label itself, since
  // the line's position on the price axis already IS the entry price;
  // repeating it as text would be redundant. Same convention as MetaTrader's
  // open-position line.
  useEffect(() => {
    if (status !== 'ok' || !seriesRef.current) return;
    let cancelled = false;

    (async () => {
      const { LineStyle } = await import('lightweight-charts');
      if (cancelled || !seriesRef.current) return;

      priceLinesRef.current.forEach(pl => { try { seriesRef.current.removePriceLine(pl); } catch (_) {} });
      priceLinesRef.current = [];

      const styles = getComputedStyle(document.documentElement);
      const accent = styles.getPropertyValue('--accent').trim() || '#00C2A8';
      const danger = styles.getPropertyValue('--danger').trim() || '#FF5470';

      trades.forEach(t => {
        if (t.status !== 'open') return; // closed trades draw nothing — no lingering markers
        const color = t.direction === 'buy' ? accent : danger;
        const pnl = typeof t.pnl === 'number' ? t.pnl : 0;
        const pnlText = `${pnl >= 0 ? '+' : '-'}$${Math.abs(pnl).toFixed(2)}`;
        // Exact entry time, to the second — makes the kind of comparison you
        // just did (checking whether two entries actually happened close
        // together) instantly verifiable instead of a guess.
        const timeText = t.openedAt ? new Date(t.openedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) : '';
        const line = seriesRef.current.createPriceLine({
          price: t.entryPrice, color, lineWidth: 1, lineStyle: LineStyle.Dashed,
          axisLabelVisible: true, title: `${t.direction.toUpperCase()} $${t.amount?.toFixed(0)}  ${pnlText}  @${timeText}`,
        });
        priceLinesRef.current.push(line);
      });
    })();

    return () => { cancelled = true; };
  }, [trades, status]);

  return (
    <div>
      <ChartToolsStyles />
      {isChartable(category) && (
        <div className="tf-row">
          {TIMEFRAMES.map(tf => (
            <button key={tf} onClick={() => setInterval_(tf)}
              style={{ padding: '.3rem .6rem', borderRadius: 6, border: '1px solid', cursor: 'pointer', fontFamily: 'var(--font-mono)', fontSize: '.72rem', fontWeight: 600,
                background: interval === tf ? 'var(--accent-bg)' : 'transparent',
                borderColor: interval === tf ? 'var(--border-strong)' : 'transparent',
                color: interval === tf ? 'var(--accent)' : 'var(--text2)' }}>
              {tf}
            </button>
          ))}
        </div>
      )}

      {status === 'unavailable' || status === 'error' ? (
        <div className="chart-box" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '.5rem',
          background: 'radial-gradient(ellipse 500px 260px at 50% 0%, var(--accent-bg) 0%, transparent 72%), var(--bg)' }}>
          <div style={{ color: 'var(--text3)', fontSize: '.85rem' }}>
            {status === 'error' ? 'Chart temporarily unavailable' : 'Live chart not yet available for this asset'}
          </div>
          <div style={{ color: 'var(--text3)', fontSize: '.72rem' }}>
            {isChartable(category) ? 'Data refreshes on a schedule — try again shortly' : 'Historical data for stocks is coming soon'}
          </div>
        </div>
      ) : (
        <div className="cd-wrap">
          <DrawingToolbar tool={tool} setTool={setTool} color={drawColor} setColor={setDrawColor}
            count={drawings.length} onUndo={undoDrawing} onClear={clearDrawings} />
          <div className="cd-area">
            <div ref={containerRef} className="chart-box" />
            {status === 'ok' && (
              <DrawingCanvas chartRef={chartRef} seriesRef={seriesRef} timesRef={timesRef}
                intervalSec={intervalToSeconds(interval)} drawings={drawings} tool={tool} color={drawColor}
                onAdd={addDrawing} onRemove={removeDrawing} onToolDone={() => setTool('cursor')} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}


// Real logos where they make sense (crypto coins, public stocks — same as any
// real brokerage shows), a designed icon for metals (not a company, no logo
// to show), and a graceful fallback to a ticker-letter badge if a logo 404s
// or no Brandfetch client ID is configured yet.
function AssetLogo({ symbol, category, fallbackText, size = 32 }) {
  const [failed, setFailed] = useState(false);

  if (category === 'metals') {
    return (
      <span style={{ width: size, height: size, borderRadius: '50%', background: 'var(--accent-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill="none">
          <rect x="2" y="7" width="20" height="12" rx="1.5" stroke="var(--accent)" strokeWidth="1.6"/>
          <rect x="5" y="9.5" width="14" height="7" rx="1" stroke="var(--accent)" strokeWidth="1.3" opacity="0.6"/>
        </svg>
      </span>
    );
  }

  const canUseLogo = BRANDFETCH_CLIENT_ID && !failed && (category === 'crypto' || category === 'stocks');
  if (canUseLogo) {
    const route = category === 'crypto' ? 'crypto' : 'ticker';
    const src = `https://cdn.brandfetch.io/${route}/${symbol}/w/${size*2}/h/${size*2}/fallback/lettermark?c=${BRANDFETCH_CLIENT_ID}`;
    return (
      <img src={src} alt={symbol} onError={() => setFailed(true)}
        style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0, background: 'var(--surface2)' }} />
    );
  }

  return (
    <span style={{
      fontSize: fallbackText?.length > 2 ? size * 0.26 + 'px' : fallbackText?.length > 1 ? size * 0.36 + 'px' : size * 0.5 + 'px',
      fontWeight: 700, width: size, height: size, display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'var(--accent-bg)', borderRadius: '50%', letterSpacing: '-0.03em', flexShrink: 0 }}>
      {fallbackText || '•'}
    </span>
  );
}

export default function TradePage({ walletAddress, walletConnected, onConnect }) {
  const [assets, setAssets] = useState({});
  const [selected, setSelected] = useState('BTC');
  const [category, setCategory] = useState('All');
  const [direction, setDirection] = useState('buy');
  const [amount, setAmount] = useState('');
  const [stopLoss, setStopLoss] = useState('');
  const [takeProfit, setTakeProfit] = useState('');
  const [closingId, setClosingId] = useState('');
  const [closingAll, setClosingAll] = useState(false);
  const [livePrice, setLivePrice] = useState(null);
  const [editingSltpId, setEditingSltpId] = useState('');
  const [editSl, setEditSl] = useState('');
  const [editTp, setEditTp] = useState('');
  const [savingSltp, setSavingSltp] = useState(false);
  const [balance, setBalance] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [userTrades, setUserTrades] = useState([]);
  const [demoMode, setDemoMode] = useState(false);
  const [demoData, setDemoData] = useState(null);
  const [demoStartAmount, setDemoStartAmount] = useState('1000');
  const [demoStarting, setDemoStarting] = useState(false);

  const fetchDemo = useCallback(async () => {
    if (!walletAddress) return;
    try {
      const res = await fetch(`/api/demo-dashboard?wallet=${walletAddress}`);
      const data = await res.json();
      if (!data.error) setDemoData(data);
    } catch (_) {}
  }, [walletAddress]);

  useEffect(() => { fetchDemo(); const i = setInterval(fetchDemo, 15000); return () => clearInterval(i); }, [fetchDemo]);

  const startDemo = async () => {
    setDemoStarting(true);
    try {
      const res = await fetch('/api/demo-init', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddress, amount: parseFloat(demoStartAmount) }),
      });
      const d = await res.json();
      if (d.success) { await fetchDemo(); } else { setError(d.error); }
    } catch (_) { setError('Network error.'); }
    setDemoStarting(false);
  };

  const toggleDemoBot = async (enabled) => {
    await fetch('/api/demo-bot-toggle', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ walletAddress, enabled }),
    });
    fetchDemo();
  };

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
      const open = data.openTrades || [];
      const closed = (data.closedTrades || []).slice(0, 20); // recent history only, keeps the chart readable
      setUserTrades([...open, ...closed]);
    } catch (_) {}
  }, [walletAddress]);

  useEffect(() => {
    fetchPrices();
    fetchBalance();
    const interval = setInterval(() => { fetchPrices(); fetchBalance(); }, 30000);
    return () => clearInterval(interval);
  }, [fetchPrices, fetchBalance]);

  useEffect(() => { setLivePrice(null); }, [selected]);

  const asset = assets[selected];
  // Live WebSocket price (same feed the chart uses) takes priority over the
  // 30s-polled price — this is what was actually causing the confusing gap
  // between what you saw and what you got when clicking Buy/Sell.
  const price = (isChartable(asset?.category) && livePrice) || asset?.price || 0;
  const spread = price * 0.003;
  const displayPrice = direction === 'buy' ? price + spread : price - spread;
  const exposure = parseFloat(amount || 0); // leverage removed — always 1x
  const estimatedPnl1Pct = exposure * 0.01;

  const filtered = Object.entries(assets).filter(([, a]) =>
    category === 'All' || a.category === category.toLowerCase()
  );

  const fmtPrice = (p) => p < 0.01 ? p.toFixed(6) : p < 1 ? p.toFixed(4) : p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const openTrade = async () => {
    if (!walletConnected) { onConnect(); return; }
    if (!amount || parseFloat(amount) <= 0) { setError('Enter an amount'); return; }
    setLoading(true); setError(''); setSuccess('');
    try {
      const endpoint = demoMode ? '/api/demo-trade' : '/api/open-trade';
      const body = demoMode
        ? { action: 'open', walletAddress, symbol: selected, direction, amount: parseFloat(amount), stopLoss: stopLoss || undefined, takeProfit: takeProfit || undefined }
        : { walletAddress, symbol: selected, direction, amount: parseFloat(amount), stopLoss: stopLoss || undefined, takeProfit: takeProfit || undefined };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.success) {
        setSuccess(`${demoMode ? '[DEMO] ' : ''}${direction.toUpperCase()} ${selected} opened at $${data.entryPrice?.toFixed(4)} \u2713`);
        setAmount(''); setStopLoss(''); setTakeProfit('');
        demoMode ? fetchDemo() : fetchBalance();
        setTimeout(() => setSuccess(''), 5000);
      } else {
        setError(data.error || 'Trade failed');
      }
    } catch (e) { setError('Network error. Please try again.'); }
    setLoading(false);
  };

  const closePosition = async (tradeId) => {
    setClosingId(tradeId);
    try {
      const endpoint = demoMode ? '/api/demo-trade' : '/api/close-trade';
      const body = demoMode ? { action: 'close', walletAddress, tradeId } : { walletAddress, tradeId };
      const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (data.success) {
        setSuccess(data.message || `Closed \u2713 ${data.pnl !== undefined ? (data.pnl >= 0 ? '+' : '') + '$' + data.pnl.toFixed(2) : ''}`);
        demoMode ? fetchDemo() : fetchBalance();
        setTimeout(() => setSuccess(''), 5000);
      } else {
        setError(data.error || 'Could not close position.');
      }
    } catch (e) { setError('Network error. Please try again.'); }
    setClosingId('');
  };

  // Closes every open position for the current mode, one at a time (same
  // endpoint and real settlement logic as a single close — no shortcut, no
  // batch endpoint, so each one gets its own fresh price and fee treatment
  // exactly as if the user clicked Close on it individually).
  const closeAllPositions = async () => {
    const openPositions = demoMode ? (demoData?.openTrades || []) : userTrades.filter(t => t.status === 'open');
    if (openPositions.length === 0) return;
    setClosingAll(true); setError(''); setSuccess('');
    let closed = 0, failed = 0, netPnl = 0;
    for (const t of openPositions) {
      try {
        const endpoint = demoMode ? '/api/demo-trade' : '/api/close-trade';
        const body = demoMode ? { action: 'close', walletAddress, tradeId: t._id } : { walletAddress, tradeId: t._id };
        const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const data = await res.json();
        if (data.success) { closed++; netPnl += data.pnl || 0; } else { failed++; }
      } catch (e) { failed++; }
    }
    demoMode ? fetchDemo() : fetchBalance();
    setSuccess(`Closed ${closed} position${closed === 1 ? '' : 's'}${failed ? `, ${failed} failed` : ''} — net ${netPnl >= 0 ? '+' : ''}$${netPnl.toFixed(2)}`);
    setTimeout(() => setSuccess(''), 6000);
    setClosingAll(false);
  };

  const startEditSltp = (t) => {
    setEditingSltpId(t._id);
    setEditSl(t.stopLoss || '');
    setEditTp(t.takeProfit || '');
    setError('');
  };

  const saveSltp = async (tradeId) => {
    setSavingSltp(true); setError('');
    try {
      const endpoint = demoMode ? '/api/demo-trade' : '/api/update-trade';
      const body = demoMode
        ? { action: 'update_sltp', walletAddress, tradeId, stopLoss: editSl, takeProfit: editTp }
        : { walletAddress, tradeId, stopLoss: editSl, takeProfit: editTp };
      const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (data.success) {
        setEditingSltpId('');
        demoMode ? fetchDemo() : fetchBalance();
      } else {
        setError(data.error || 'Could not update stop loss / take profit.');
      }
    } catch (e) { setError('Network error. Please try again.'); }
    setSavingSltp(false);
  };

  return (
    <>
      <Head><title>Trade | SnipeXTrade</title></Head>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'1.5rem', flexWrap:'wrap', gap:'1rem' }}>
        <div>
          <div className="page-title">Trade</div>
          <div style={{ color:'var(--text2)', fontSize:'.82rem', marginTop:'.2rem' }}>Trade crypto, metals & stocks with USDT</div>
        </div>
        <div style={{ display:'flex', alignItems:'center', gap:'.6rem', flexWrap:'wrap' }}>
          <button onClick={() => setDemoMode(m => !m)}
            style={{ display:'flex', alignItems:'center', gap:'.5rem', padding:'.4rem .85rem', borderRadius:8, border:'1px solid', cursor:'pointer', fontFamily:'inherit', fontSize:'.8rem', fontWeight:600,
              background: demoMode ? 'rgba(255,170,0,0.1)' : 'var(--surface)', borderColor: demoMode ? 'rgba(255,170,0,0.4)' : 'var(--border)', color: demoMode ? '#ffaa00' : 'var(--text2)' }}>
            <span style={{ width:7, height:7, borderRadius:'50%', background: demoMode ? '#ffaa00' : 'var(--text3)' }} />
            {demoMode ? 'DEMO MODE — no real funds' : 'Switch to Demo'}
          </button>
          {walletConnected && !demoMode && (
            <div style={{ background:'var(--accent-bg)', border:'1px solid var(--border)', borderRadius:8, padding:'.4rem .85rem', fontSize:'.82rem' }}>
              Balance: <strong className="mono" style={{ color:'var(--accent)' }}>${balance.toFixed(2)} USDT</strong>
            </div>
          )}
          {walletConnected && demoMode && demoData?.demoModeEnabled && (
            <div style={{ background:'rgba(255,170,0,0.08)', border:'1px solid rgba(255,170,0,0.3)', borderRadius:8, padding:'.4rem .85rem', fontSize:'.82rem' }}>
              Demo Balance: <strong className="mono" style={{ color:'#ffaa00' }}>${(demoData.demoBalance || 0).toFixed(2)} USDT</strong>
            </div>
          )}
          <button className="btn btn-secondary" onClick={fetchPrices} style={{ fontSize:'.78rem', padding:'.4rem .8rem' }}>
            {refreshing ? '\u27F3' : '\u21BB'} Refresh
          </button>
        </div>
      </div>

      <div className="trade-grid">

        {/* Chart placeholder + selected-asset panel */}
        <div>
          <div className="card" style={{ padding:0, overflow:'hidden' }}>

            {/* Asset selector trigger (opens modal) */}
            <div style={{ padding:'1rem 1.25rem', borderBottom:'1px solid var(--border)', display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:'.75rem' }}>
              <button onClick={() => setAssetModalOpen(true)} style={{
                display:'flex', alignItems:'center', gap:'.65rem', background:'var(--surface)', border:'1px solid var(--border-strong)',
                borderRadius:10, padding:'.5rem .9rem .5rem .5rem', cursor:'pointer', fontFamily:'inherit' }}>
                <AssetLogo symbol={selected} category={asset?.category} fallbackText={asset?.icon} size={32} />
                <span style={{ textAlign:'left' }}>
                  <div style={{ fontWeight:700, fontSize:'.9rem', color:'var(--text)' }}>{asset?.name || selected}</div>
                  <div style={{ fontSize:'.7rem', color:'var(--text2)' }}>{selected} / USDT</div>
                </span>
                <span style={{ color:'var(--text2)', marginLeft:'.2rem', display:'flex', alignItems:'center' }}>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2.5 4.5L6 8L9.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
                </span>
              </button>
              <div style={{ display:'flex', alignItems:'baseline', gap:'.6rem' }}>
                <div className="mono" style={{ fontSize:'1.35rem', fontWeight:700, color:'var(--text)' }}>
                  ${price < 1 ? price.toFixed(4) : price.toLocaleString('en-US', {minimumFractionDigits:2, maximumFractionDigits:2})}
                </div>
                <div className="mono" style={{ fontSize:'.85rem', fontWeight:600, padding:'.2rem .5rem', borderRadius:6,
                  color: (asset?.change24h||0) >= 0 ? 'var(--accent)' : 'var(--danger)',
                  background: (asset?.change24h||0) >= 0 ? 'var(--accent-bg)' : 'var(--danger-bg)' }}>
                  {(asset?.change24h||0) >= 0 ? '+' : ''}{(asset?.change24h||0).toFixed(2)}%
                </div>
              </div>
            </div>

            {/* Chart */}
            <PriceChart symbol={selected} category={asset?.category} trades={(demoMode ? [...(demoData?.openTrades||[]), ...(demoData?.closedTrades||[])] : userTrades).filter(t => t.symbol === selected)} onLivePrice={setLivePrice} />
          </div>
        </div>

        {/* Trade panel */}
        <div className="trade-ticket">
          {demoMode && !demoData?.demoModeEnabled ? (
            <div className="card">
              <div style={{ fontWeight:700, marginBottom:'.5rem' }}>Start Demo Trading</div>
              <div style={{ color:'var(--text2)', fontSize:'.82rem', marginBottom:'1rem' }}>Pick a virtual starting balance — no real funds involved. Reset anytime.</div>
              <div className="input-label">Starting balance ($10 – $10,000)</div>
              <input className="input mono" type="number" min="10" max="10000" value={demoStartAmount} onChange={e => setDemoStartAmount(e.target.value)} style={{ marginBottom:'1rem' }} />
              <button className="btn btn-primary btn-full" onClick={startDemo} disabled={demoStarting || !walletConnected}>
                {!walletConnected ? 'Sign up to start demo' : demoStarting ? 'Starting...' : 'Start Demo'}
              </button>
            </div>
          ) : (
          <div className="card">
            {demoMode && demoData?.demoModeEnabled && (
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'.6rem .75rem', background:'rgba(255,170,0,0.06)', border:'1px solid rgba(255,170,0,0.25)', borderRadius:8, marginBottom:'1.1rem' }}>
                <div>
                  <div style={{ fontSize:'.8rem', fontWeight:600, color:'#ffaa00' }}>AlgoBot (Demo)</div>
                  <div style={{ fontSize:'.7rem', color:'var(--text3)' }}>Real signals, simulated on your demo balance</div>
                </div>
                <button onClick={() => toggleDemoBot(!demoData.demoBotEnabled)}
                  style={{ width:40, height:22, borderRadius:11, border:'none', cursor:'pointer', position:'relative', background: demoData.demoBotEnabled ? '#ffaa00' : 'var(--border-strong)' }}>
                  <span style={{ position:'absolute', top:2, left: demoData.demoBotEnabled ? 20 : 2, width:18, height:18, borderRadius:'50%', background:'#fff', transition:'left .15s' }} />
                </button>
              </div>
            )}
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
              <input className="input mono" type="number" placeholder="Min $10" value={amount} onChange={e => setAmount(e.target.value)} min="10" />
              {walletConnected && (
                <div style={{ display:'flex', gap:'.4rem', marginTop:'.4rem' }}>
                  {[25, 50, 75, 100].map(pct => (
                    <button key={pct} onClick={() => {
                      const availableBalance = demoMode ? (demoData?.demoBalance || 0) : balance;
                      setAmount(((availableBalance * pct) / 100).toFixed(2));
                    }}
                      className="mono pct-btn"
                      style={{ flex:1, padding:'.2rem', background:'var(--surface)', border:'1px solid var(--border)', borderRadius:6, color:'var(--text2)', fontSize:'.7rem', cursor:'pointer', fontFamily:'inherit' }}>
                      {pct}%
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Stop Loss / Take Profit — optional, checked every 2 min and auto-closed when hit */}
            <div style={{ marginBottom:'1.25rem', display:'grid', gridTemplateColumns:'1fr 1fr', gap:'.6rem' }}>
              <div>
                <div className="input-label">Stop Loss <span style={{ color:'var(--text3)', fontWeight:400 }}>(optional)</span></div>
                <input className="input mono" type="number" placeholder="Price" value={stopLoss} onChange={e => setStopLoss(e.target.value)} />
              </div>
              <div>
                <div className="input-label">Take Profit <span style={{ color:'var(--text3)', fontWeight:400 }}>(optional)</span></div>
                <input className="input mono" type="number" placeholder="Price" value={takeProfit} onChange={e => setTakeProfit(e.target.value)} />
              </div>
            </div>

            {/* Trade summary */}
            {amount && parseFloat(amount) > 0 && (
              <div style={{ background:'var(--surface)', border:'1px solid var(--border)', borderRadius:8, padding:'.85rem', marginBottom:'1rem', fontSize:'.8rem' }}>
                <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.4rem' }}>
                  <span className="muted">Entry price</span>
                  <span className="mono">${displayPrice < 1 ? displayPrice.toFixed(4) : displayPrice.toFixed(2)}</span>
                </div>
                <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.4rem' }}>
                  <span className="muted">Margin</span>
                  <span className="mono">${parseFloat(amount).toFixed(2)} USDT</span>
                </div>
                <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.4rem' }}>
                  <span className="muted">Exposure</span>
                  <span className="mono">${exposure.toFixed(2)} USDT</span>
                </div>
                <div style={{ display:'flex', justifyContent:'space-between', paddingTop:'.4rem', borderTop:'1px solid var(--border)' }}>
                  <span className="muted">Est. P&L per 1%</span>
                  <span className="mono" style={{ color:'var(--accent)' }}>+${estimatedPnl1Pct.toFixed(2)}</span>
                </div>
              </div>
            )}

            {error && (
              <div style={{ background:'var(--danger-bg)', border:'1px solid var(--border-strong)', borderRadius:8, padding:'.65rem .9rem', marginBottom:'.85rem', fontSize:'.8rem', color:'var(--danger)' }}>
                ⚠ {error}
              </div>
            )}
            {success && (
              <div style={{ background:'var(--accent-bg)', border:'1px solid var(--border-strong)', borderRadius:8, padding:'.65rem .9rem', marginBottom:'.85rem', fontSize:'.8rem', color:'var(--accent)' }}>
                ✓ {success}
              </div>
            )}

            <button className={`btn ${direction==='buy' ? 'btn-buy' : 'btn-sell'} btn-full`}
              onClick={openTrade} disabled={loading || (walletConnected && !(price > 0))}>
              {loading ? <><span className="spinner" style={{width:14,height:14}} /> Opening...</>
                : walletConnected && !(price > 0) ? 'Price unavailable'
                : walletConnected ? `${direction === 'buy' ? '\u25B2 BUY' : '\u25BC SELL'} ${selected}${demoMode ? ' (Demo)' : ''}`
                : 'Sign Up to Trade'}
            </button>

            <div style={{ marginTop:'.75rem', fontSize:'.72rem', color:'var(--text3)', textAlign:'center', lineHeight:'1.5' }}>
              Spread: 0.3% | Prices sourced from live feeds
            </div>
          </div>
          )}
        </div>
      </div>

      {/* Open Positions — this is where you actually close a trade */}
      {walletConnected && (() => {
        const openPositions = demoMode ? (demoData?.openTrades || []) : (userTrades.filter(t => t.status === 'open'));
        return (
          <div className="card" style={{ padding:0, marginTop:'1.5rem', overflow:'hidden' }}>
            <div style={{ padding:'1rem 1.25rem', fontWeight:700, fontSize:'.9rem', borderBottom:'1px solid var(--border)', display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:'.6rem' }}>
              <span>Open Positions {demoMode && <span style={{ color:'#ffaa00', fontWeight:600, fontSize:'.75rem' }}>(Demo)</span>}</span>
              {openPositions.length > 0 && (
                <button className="btn btn-danger" style={{ fontSize:'.78rem', padding:'.4rem .9rem' }}
                  disabled={closingAll} onClick={closeAllPositions}>
                  {closingAll ? 'Closing all...' : `Close All (${openPositions.length})`}
                </button>
              )}
            </div>
            {openPositions.length === 0 ? (
              <div className="empty-state">No open positions{demoMode ? ' in demo' : ''}.</div>
            ) : (
              <div className="table-wrap">
                <table className="rt">
                  <thead><tr><th>Asset</th><th>Direction</th><th>Entry</th><th>Size</th><th>SL / TP</th><th>P&L</th><th>Opened</th><th></th></tr></thead>
                  <tbody>
                    {openPositions.map(t => (
                      <tr key={t._id}>
                        <td data-label="Asset" style={{ fontWeight:600 }}>{t.symbol}</td>
                        <td data-label="Direction" className={t.direction === 'buy' ? 'green' : 'red'} style={{ textTransform:'uppercase', fontSize:'.75rem', fontWeight:700 }}>{t.direction}</td>
                        <td data-label="Entry" className="mono"><div className="rt-cell">
                          ${t.entryPrice?.toFixed(4)}
                          {t.marketPriceAtEntry && (
                            <div style={{ fontSize:'.65rem', color:'var(--text3)' }}>mkt ${t.marketPriceAtEntry.toFixed(2)} + spread</div>
                          )}
                          {t.openedAt && (
                            <div className="rt-hide-m" style={{ fontSize:'.65rem', color:'var(--text3)' }}>{new Date(t.openedAt).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:false })}</div>
                          )}
                        </div></td>
                        <td data-label="Size" className="mono">${t.amount?.toFixed(2)}</td>
                        <td data-label="SL / TP" className="mono" style={{ fontSize:'.75rem', color:'var(--text3)' }}>
                          {editingSltpId === t._id ? (
                            <div className="rt-edit" style={{ display:'flex', gap:'.3rem', alignItems:'center' }}>
                              <input className="input mono" value={editSl} onChange={e => setEditSl(e.target.value)} placeholder="SL" style={{ width:70, padding:'.25rem .4rem', fontSize:'.72rem' }} />
                              <input className="input mono" value={editTp} onChange={e => setEditTp(e.target.value)} placeholder="TP" style={{ width:70, padding:'.25rem .4rem', fontSize:'.72rem' }} />
                              <button className="btn btn-primary" style={{ fontSize:'.68rem', padding:'.25rem .5rem' }} disabled={savingSltp} onClick={() => saveSltp(t._id)}>{savingSltp ? '...' : 'Save'}</button>
                              <button className="btn btn-secondary" style={{ fontSize:'.68rem', padding:'.25rem .5rem' }} onClick={() => setEditingSltpId('')}>✕</button>
                            </div>
                          ) : (
                            <span style={{ cursor:'pointer' }} onClick={() => startEditSltp(t)}>
                              {t.stopLoss ? `SL $${t.stopLoss}` : '— SL'} / {t.takeProfit ? `TP $${t.takeProfit}` : '— TP'} <span style={{ color:'var(--accent)' }}>Edit</span>
                            </span>
                          )}
                        </td>
                        <td data-label="P&L" className={`mono ${(t.pnl||0) >= 0 ? 'green' : 'red'}`}>{(t.pnl||0) >= 0 ? '+' : ''}${(t.pnl||0).toFixed(2)}</td>
                        <td data-label="Opened" className="mono" style={{ fontSize:'.72rem', color:'var(--text3)' }}>
                          {t.openedAt ? new Date(t.openedAt).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit', second:'2-digit' }) : '—'}
                        </td>
                        <td data-label="" className="rt-action">
                          <button className="btn btn-secondary" style={{ fontSize:'.75rem', padding:'.35rem .75rem' }}
                            onClick={() => closePosition(t._id)} disabled={closingId === t._id}>
                            {closingId === t._id ? '...' : 'Close'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })()}

      {/* Asset selector modal */}
      {assetModalOpen && (
        <div className="modal-overlay" onClick={() => setAssetModalOpen(false)}>
          <div className="modal" style={{ maxWidth: 560 }} onClick={e => e.stopPropagation()}>
            <div className="modal-hd" style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
              <div>
                <div className="modal-title">Select asset</div>
                <div className="modal-sub">Crypto, metals and stocks — settled in USDT</div>
              </div>
              <button onClick={() => setAssetModalOpen(false)} style={{ background:'transparent', border:'none', color:'var(--text2)', fontSize:'1.2rem', cursor:'pointer', padding:'.25rem .5rem' }}>✕</button>
            </div>

            <div style={{ padding:'.85rem 1.5rem 0', display:'flex', gap:'.4rem', flexWrap:'wrap' }}>
              {CATEGORIES.map(c => (
                <button key={c} onClick={() => setCategory(c)}
                  style={{ padding:'.35rem .85rem', borderRadius:20, border:'1px solid', fontSize:'.78rem', fontWeight:600, cursor:'pointer', fontFamily:'inherit',
                    background: category===c ? 'var(--accent-bg)' : 'var(--surface)',
                    borderColor: category===c ? 'var(--border-strong)' : 'var(--border)',
                    color: category===c ? 'var(--accent)' : 'var(--text2)' }}>
                  {c}
                </button>
              ))}
            </div>

            <div className="modal-body asset-list" style={{ paddingTop:'1rem' }}>
              {filtered.length === 0 ? (
                <div className="empty-state">Loading prices...</div>
              ) : filtered.map(([symbol, a]) => (
                <div key={symbol} onClick={() => { setSelected(symbol); setAssetModalOpen(false); }}
                  style={{ display:'flex', alignItems:'center', padding:'.6rem .5rem', borderRadius:8, cursor:'pointer',
                    background: selected===symbol ? 'var(--accent-bg)' : 'transparent' }}>
                  <AssetLogo symbol={symbol} category={a.category} fallbackText={a.icon} size={32} />
                  <div style={{ flex:1, marginLeft:'.5rem' }}>
                    <div style={{ fontWeight:600, fontSize:'.85rem' }}>{a.symbol}</div>
                    <div style={{ fontSize:'.72rem', color:'var(--text3)' }}>{a.name}</div>
                  </div>
                  <div className="mono asset-price" style={{ fontSize:'.82rem', fontWeight:600 }}>${fmtPrice(a.price)}</div>
                  <div className="mono asset-change" style={{ fontSize:'.78rem', fontWeight:600, color: (a.change24h||0) >= 0 ? 'var(--accent)' : 'var(--danger)' }}>
                    {(a.change24h||0) >= 0 ? '+' : ''}{(a.change24h||0).toFixed(2)}%
                  </div>
                  <div className="mono asset-spread" style={{ fontSize:'.72rem', color:'var(--text3)' }}>0.3%</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
