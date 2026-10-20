import { useState, useEffect, useCallback, useRef } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { ChartToolsStyles, DrawingToolbar, DrawingCanvas, useDrawings } from '../components/ChartDrawingTools';
import Icon from '../components/Icon';
import { isForex, FOREX_SPECS, LOT_PRESETS, lotSizeToMargin, calculateForexPnL } from '../lib/forexSpecs';

const DEMO_GUIDE_KEY = 'bfxm_demo_guide_dismissed';
import { PALETTE, intervalToSeconds } from '../lib/chartDrawings';
import { chartStreamUrl, isChartable, TRADINGVIEW_SYMBOLS } from '../lib/chartSources';

const CATEGORIES = ['All', 'Crypto', 'Metals', 'Stocks', 'Forex'];
const BINARY_DURATIONS = [
  { label: '30s', seconds: 30 },
  { label: '1m', seconds: 60 },
  { label: '5m', seconds: 300 },
  { label: '15m', seconds: 900 },
  { label: '30m', seconds: 1800 },
  { label: '1h', seconds: 3600 },
];
const BINARY_PRESETS = [5, 10, 25, 50, 100];
const BRANDFETCH_CLIENT_ID = process.env.NEXT_PUBLIC_BRANDFETCH_CLIENT_ID || '';
const TIMEFRAMES = ['1m', '5m', '15m', '30m', '1h', '4h', '1d']; // real Binance intervals

function readChartTheme() {
  const s = getComputedStyle(document.documentElement);
  const v = (name, fallback) => s.getPropertyValue(name).trim() || fallback;
  return {
    text: v('--text3', '#7C8597'), grid: v('--chart-grid', 'rgba(255,255,255,0.045)'), border: v('--border', '#1D232D'),
    up: v('--accent', '#00D4AA'), down: v('--danger', '#F75467'), label: v('--raised', '#262626'), font: v('--font-mono', 'monospace'),
  };
}

function chartOptions(c, LineStyle) {
  const cross = { color: c.text, width: 1, style: LineStyle.Dashed, labelBackgroundColor: c.label };
  return {
    layout: { background: { type: 'solid', color: 'transparent' }, textColor: c.text, fontFamily: c.font, fontSize: 11 },
    grid: { vertLines: { color: c.grid }, horzLines: { color: c.grid } },
    crosshair: { vertLine: cross, horzLine: cross },
    timeScale: { borderColor: c.border, timeVisible: true, secondsVisible: false },
    rightPriceScale: { borderColor: c.border },
  };
}

// Bumps whenever <html data-theme> flips, so canvas-drawn chart colours can follow it.
function useThemeVersion() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const mo = new MutationObserver(() => setVersion(v => v + 1));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);
  return version;
}

function TradingViewChart({ symbol, tvSymbol }) {
  const containerRef = useRef(null);
  const themeVersion = useThemeVersion();

  useEffect(() => {
    if (!tvSymbol || !containerRef.current) return;
    let cancelled = false;

    const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
    const containerId = `tv_${symbol}_${Date.now()}`;

    function create() {
      if (cancelled || !containerRef.current) return;
      const style = containerRef.current.querySelector('style');
      containerRef.current.innerHTML = '';
      if (style) containerRef.current.appendChild(style);
      const el = document.createElement('div');
      el.id = containerId;
      el.style.width = '100%';
      el.style.height = '100%';
      containerRef.current.appendChild(el);
      new window.TradingView.widget({
        container_id: containerId,
        autosize: true,
        symbol: tvSymbol,
        interval: '15',
        timezone: 'Etc/UTC',
        theme: isDark ? 'dark' : 'light',
        style: '1',
        locale: 'en',
        toolbar_bg: isDark ? '#0D0D0D' : '#F5F5F5',
        enable_publishing: false,
        hide_side_toolbar: true,
        allow_symbol_change: false,
        save_image: false,
      });
    }

    if (window.TradingView) {
      create();
    } else {
      const s = document.createElement('script');
      s.src = 'https://s3.tradingview.com/tv.js';
      s.async = true;
      s.onload = create;
      document.head.appendChild(s);
    }

    return () => {
      cancelled = true;
      if (containerRef.current) containerRef.current.innerHTML = '';
    };
  }, [symbol, tvSymbol, themeVersion]);

  return (
    <div ref={containerRef} className="chart-box" style={{ overflow: 'hidden' }}>
      <style>{`.chart-box iframe { width: 100% !important; height: 100% !important; }`}</style>
    </div>
  );
}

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
  const themeVersion = useThemeVersion();

  useEffect(() => {
    if (!isChartable(category) || TRADINGVIEW_SYMBOLS[symbol]) { setStatus('unavailable'); return; }
    let cancelled = false;

    (async () => {
      setStatus('loading');
      try {
        const { createChart, LineStyle } = await import('lightweight-charts');
        const res = await fetch(`/api/candles?symbol=${symbol}&interval=${interval}`);
        const data = await res.json();
        if (cancelled) return;

        if (!data.available || !data.candles?.length) { setStatus('unavailable'); return; }

        if (chartRef.current) { chartRef.current.remove(); chartRef.current = null; }
        if (!containerRef.current) return;

        const c = readChartTheme();
        const chart = createChart(containerRef.current, {
          ...chartOptions(c, LineStyle),
          autoSize: true, // follows its container (rotation, sidebar, keyboard); height comes from .chart-box
          handleScroll: { vertTouchDrag: false }, // vertical swipes scroll the page instead of getting trapped by the chart
        });
        const series = chart.addCandlestickSeries({
          upColor: c.up, downColor: c.down, borderVisible: false,
          wickUpColor: c.up, wickDownColor: c.down,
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

  useEffect(() => {
    if (!themeVersion || status !== 'ok' || !chartRef.current || !seriesRef.current) return;
    let cancelled = false;
    import('lightweight-charts').then(({ LineStyle }) => {
      if (cancelled || !chartRef.current || !seriesRef.current) return;
      const c = readChartTheme();
      chartRef.current.applyOptions(chartOptions(c, LineStyle));
      seriesRef.current.applyOptions({ upColor: c.up, downColor: c.down, wickUpColor: c.up, wickDownColor: c.down });
    });
    return () => { cancelled = true; };
  }, [themeVersion, status]);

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

      const { up, down } = readChartTheme();

      trades.forEach(t => {
        if (t.status !== 'open') return; // closed trades draw nothing — no lingering markers
        const color = t.direction === 'buy' ? up : down;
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
  }, [trades, status, themeVersion]);

  return (
    <div>
      <ChartToolsStyles />
      {isChartable(category) && !TRADINGVIEW_SYMBOLS[symbol] && (
        <div className="tf-row" role="group" aria-label="Chart timeframe">
          {TIMEFRAMES.map(tf => (
            <button key={tf} type="button" onClick={() => setInterval_(tf)} className={`tf-btn${interval === tf ? ' active' : ''}`} aria-pressed={interval === tf}>
              {tf}
            </button>
          ))}
          {status === 'ok' && (
            <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '.45rem', fontSize: '.72rem', color: 'var(--text3)', paddingLeft: '.75rem', flexShrink: 0 }}>
              <span className="live-dot" /> Live
            </span>
          )}
        </div>
      )}

      {TRADINGVIEW_SYMBOLS[symbol] ? (
        <TradingViewChart symbol={symbol} tvSymbol={TRADINGVIEW_SYMBOLS[symbol]} />
      ) : status === 'unavailable' || status === 'error' ? (
        <div className="chart-box" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '.5rem',
          background: 'radial-gradient(ellipse 500px 260px at 50% 0%, var(--accent-bg) 0%, transparent 72%), var(--surface)' }}>
          <div className="empty-icon" style={{ marginBottom: '.5rem' }}><Icon name="chart" size={20} /></div>
          <div style={{ color: 'var(--text2)', fontSize: '.875rem', fontWeight: 500 }}>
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
      background: 'var(--accent-bg)', color: 'var(--accent)', borderRadius: '50%', letterSpacing: '-0.03em', flexShrink: 0 }}>
      {fallbackText || '•'}
    </span>
  );
}

export default function TradePage({ walletAddress, walletConnected, onConnect }) {
  const [assets, setAssets] = useState({});
  const [selected, setSelected] = useState('GOLD');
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
  const [guideDismissed, setGuideDismissed] = useState(true); // assume dismissed until we read storage (avoids a flash)
  const [chartFullscreen, setChartFullscreen] = useState(false);
  const [tradeMode, setTradeMode] = useState('standard'); // 'standard' | 'binary'
  const [lots, setLots] = useState('0.01');
  const [binaryDuration, setBinaryDuration] = useState(60);
  const [binaryInvestment, setBinaryInvestment] = useState('');

  useEffect(() => {
    try { setGuideDismissed(localStorage.getItem(DEMO_GUIDE_KEY) === '1'); } catch (_) { setGuideDismissed(false); }
  }, []);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && chartFullscreen) setChartFullscreen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chartFullscreen]);
  const dismissGuide = () => {
    setGuideDismissed(true);
    try { localStorage.setItem(DEMO_GUIDE_KEY, '1'); } catch (_) {}
  };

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
    const fast = setInterval(fetchBalance, 5000);
    const slow = setInterval(fetchPrices, 15000);
    return () => { clearInterval(fast); clearInterval(slow); };
  }, [fetchPrices, fetchBalance]);

  useEffect(() => { setLivePrice(null); }, [selected]);

  const asset = assets[selected];
  const price = (isChartable(asset?.category) && livePrice) || asset?.price || 0;
  const spread = price * 0.003;
  const displayPrice = direction === 'buy' ? price + spread : price - spread;
  const isForexPair = isForex(selected);
  const forexSpec = isForexPair ? FOREX_SPECS[selected] : null;
  const forexMargin = isForexPair && price > 0 ? lotSizeToMargin(selected, parseFloat(lots) || 0, price) : 0;
  const exposure = isForexPair ? forexMargin : parseFloat(amount || 0);
  const estimatedPnl1Pct = exposure * 0.01;

  const openPositions = demoMode ? (demoData?.openTrades || []) : userTrades.filter(t => t.status === 'open');
  const unrealizedPnl = openPositions.reduce((sum, t) => {
    if (t.tradeType === 'binary') return sum;
    const curPx = t.currentPrice || assets[t.symbol]?.price || t.entryPrice;
    if (!curPx || !t.entryPrice) return sum;
    if (t.lots && isForex(t.symbol)) {
      return sum + calculateForexPnL(t.symbol, t.direction, t.lots, t.entryPrice, curPx);
    }
    const diff = t.direction === 'buy' ? curPx - t.entryPrice : t.entryPrice - curPx;
    return sum + (diff / t.entryPrice) * (t.amount || 0) * (t.leverage || 1);
  }, 0);
  const openMargin = openPositions.reduce((sum, t) => sum + (t.tradeType === 'binary' ? (t.investment || 0) : (t.amount || 0)), 0);
  const currentBalance = demoMode ? (demoData?.demoBalance || 0) : balance;
  const equity = currentBalance + openMargin + unrealizedPnl;
  const freeMargin = equity - openMargin;

  const filtered = Object.entries(assets).filter(([, a]) =>
    category === 'All' || a.category === category.toLowerCase()
  );

  const fmtPrice = (p, cat) => {
    if (cat === 'forex') return p > 100 ? p.toFixed(2) : p.toFixed(4);
    return p < 0.01 ? p.toFixed(6) : p < 1 ? p.toFixed(4) : p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const openTrade = async () => {
    if (!walletConnected) { onConnect(); return; }

    if (tradeMode === 'binary') {
      const inv = parseFloat(binaryInvestment);
      if (!inv || inv < 1) { setError('Enter an investment amount'); return; }
      setLoading(true); setError(''); setSuccess('');
      try {
        const res = await fetch('/api/binary-trade', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ walletAddress, symbol: selected, direction, investment: inv, durationSeconds: binaryDuration, demoMode }),
        });
        const data = await res.json();
        if (data.success) {
          setSuccess(`${demoMode ? '[DEMO] ' : ''}${direction === 'buy' ? 'UP' : 'DOWN'} ${selected} \u2014 $${inv} for ${BINARY_DURATIONS.find(d => d.seconds === binaryDuration)?.label || binaryDuration + 's'} \u2713`);
          setBinaryInvestment('');
          demoMode ? fetchDemo() : fetchBalance();
          setTimeout(() => setSuccess(''), 5000);
        } else { setError(data.error || 'Trade failed'); }
      } catch (e) { setError('Network error. Please try again.'); }
      setLoading(false);
      return;
    }

    const tradeAmount = isForexPair ? forexMargin : parseFloat(amount);
    if (!tradeAmount || tradeAmount <= 0) { setError(isForexPair ? 'Select a lot size' : 'Enter an amount'); return; }
    setLoading(true); setError(''); setSuccess('');
    try {
      const endpoint = demoMode ? '/api/demo-trade' : '/api/open-trade';
      const body = demoMode
        ? { action: 'open', walletAddress, symbol: selected, direction, amount: tradeAmount, lots: isForexPair ? parseFloat(lots) : undefined, stopLoss: stopLoss || undefined, takeProfit: takeProfit || undefined }
        : { walletAddress, symbol: selected, direction, amount: tradeAmount, lots: isForexPair ? parseFloat(lots) : undefined, stopLoss: stopLoss || undefined, takeProfit: takeProfit || undefined };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.success) {
        const lotLabel = isForexPair ? ` (${lots} lot)` : '';
        setSuccess(`${demoMode ? '[DEMO] ' : ''}${direction.toUpperCase()} ${selected}${lotLabel} opened at $${data.entryPrice?.toFixed(4)} \u2713`);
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
    const closeable = openPositions.filter(t => t.tradeType !== 'binary');
    if (closeable.length === 0) return;
    setClosingAll(true); setError(''); setSuccess('');
    let closed = 0, failed = 0, netPnl = 0;
    for (const t of closeable) {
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
      <Head><title>Trade | Bitget FX Markets</title></Head>
      <div className="page-head">
        <div>
          <h1 className="page-title">Trade</h1>
          <div className="page-sub">Trade gold, forex, crypto, metals & stocks with USDT</div>
        </div>
        <div style={{ display:'flex', alignItems:'center', gap:'.5rem', flexWrap:'wrap' }}>
          <button type="button" className={`pill${demoMode ? ' warn' : ''}`} onClick={() => setDemoMode(m => !m)} aria-pressed={demoMode}>
            <span style={{ width:7, height:7, borderRadius:'50%', background: demoMode ? 'var(--warning)' : 'var(--text3)' }} />
            {demoMode ? 'Demo mode — no real funds' : 'Switch to demo'}
          </button>
          {walletConnected && !demoMode && (
            <div style={{ display:'flex', gap:'.4rem', flexWrap:'wrap' }}>
              <div className="pill">Balance <strong>${balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></div>
              <div className="pill">Equity <strong>${equity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></div>
              {openPositions.length > 0 && (
                <div className={`pill${unrealizedPnl >= 0 ? '' : ' warn'}`}>P&L <strong style={{ color: unrealizedPnl >= 0 ? 'var(--accent)' : 'var(--danger)' }}>{unrealizedPnl >= 0 ? '+' : ''}{unrealizedPnl.toFixed(2)}</strong></div>
              )}
            </div>
          )}
          {walletConnected && demoMode && demoData?.demoModeEnabled && (
            <div style={{ display:'flex', gap:'.4rem', flexWrap:'wrap' }}>
              <div className="pill warn">Demo <strong>${(demoData.demoBalance || 0).toFixed(2)}</strong></div>
              {openPositions.length > 0 && (
                <div className={`pill${unrealizedPnl >= 0 ? '' : ' warn'}`}>P&L <strong style={{ color: unrealizedPnl >= 0 ? 'var(--accent)' : 'var(--danger)' }}>{unrealizedPnl >= 0 ? '+' : ''}{unrealizedPnl.toFixed(2)}</strong></div>
              )}
            </div>
          )}
          <button type="button" className="theme-toggle" onClick={fetchPrices} aria-label="Refresh prices" title="Refresh prices">
            <Icon name="refresh" size={16} className={refreshing ? 'spin' : undefined} />
          </button>
        </div>
      </div>

      {demoMode && (
        <div className="demo-banner">
          <Icon name="info" size={16} />
          <span><strong>Demo mode.</strong> Practice with virtual funds — live prices, no real money.</span>
          {walletConnected && demoData?.demoModeEnabled && (
            <Link href="/wallet?tab=deposit" className="demo-banner-cta">Deposit to trade for real <Icon name="arrow" size={13} /></Link>
          )}
        </div>
      )}

      {demoMode && walletConnected && !guideDismissed && (() => {
        const started = !!demoData?.demoModeEnabled;
        const traded = ((demoData?.openTrades?.length || 0) + (demoData?.closedTrades?.length || 0)) > 0;
        const closed = (demoData?.closedTrades?.length || 0) > 0;
        const steps = [
          { done: started, label: 'Start demo mode', hint: 'Pick a virtual balance to practice with.' },
          { done: traded, label: 'Open your first trade', hint: 'Choose an asset, pick Buy or Sell, enter an amount.' },
          { done: closed, label: 'Close it and see your result', hint: 'Your P&L moves live — close to lock it in.' },
        ];
        const allDone = steps.every(s => s.done);
        const currentIdx = steps.findIndex(s => !s.done);
        return (
          <div className="card demo-guide">
            <button type="button" className="icon-btn demo-guide-x" onClick={dismissGuide} aria-label="Dismiss guide"><Icon name="close" size={16} /></button>
            {allDone ? (
              <div className="demo-guide-done">
                <div className="icon-tile"><Icon name="check" size={20} /></div>
                <div style={{ flex:'1 1 240px' }}>
                  <div style={{ fontWeight:600, fontSize:'.95rem', marginBottom:'.15rem' }}>You&rsquo;ve made your first demo trade</div>
                  <div style={{ color:'var(--text2)', fontSize:'.8125rem', lineHeight:1.5 }}>Real trading works exactly the same — same live prices, same tools. When you&rsquo;re ready, deposit USDT to trade for real.</div>
                </div>
                <div style={{ display:'flex', gap:'.5rem', flexShrink:0, flexWrap:'wrap' }}>
                  <button type="button" className="btn btn-ghost" onClick={dismissGuide}>Keep practicing</button>
                  <Link href="/wallet?tab=deposit" className="btn btn-primary">Deposit USDT</Link>
                </div>
              </div>
            ) : (
              <>
                <div className="section-title" style={{ marginBottom:'.85rem' }}>New here? Make a practice trade</div>
                <div className="demo-steps">
                  {steps.map((s, i) => (
                    <div key={i} className={`demo-step${s.done ? ' done' : i === currentIdx ? ' current' : ''}`}>
                      <span className="demo-step-mark">{s.done ? <Icon name="check" size={13} /> : i + 1}</span>
                      <div style={{ minWidth:0 }}>
                        <div className="demo-step-label">{s.label}</div>
                        <div className="demo-step-hint">{s.hint}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        );
      })()}

      <div className="trade-grid">

        {/* Chart + selected-asset panel */}
        <div>
          <div className={`card${chartFullscreen ? ' chart-fullscreen' : ''}`} style={{ padding:0, overflow:'hidden' }}>

            {/* Asset selector trigger (opens modal) */}
            <div className="card-head">
              <button type="button" onClick={() => setAssetModalOpen(true)} aria-haspopup="dialog" style={{
                display:'flex', alignItems:'center', gap:'.7rem', background:'var(--surface)', border:'1px solid var(--border)',
                borderRadius:12, padding:'.4rem .75rem .4rem .4rem', cursor:'pointer', fontFamily:'inherit', color:'var(--text)' }}>
                <AssetLogo symbol={selected} category={asset?.category} fallbackText={asset?.icon} size={34} />
                <span style={{ textAlign:'left' }}>
                  <div style={{ fontWeight:600, fontSize:'.9375rem', letterSpacing:'-.01em' }}>{asset?.name || selected}</div>
                  <div style={{ fontSize:'.72rem', color:'var(--text3)' }}>{selected} / USDT</div>
                </span>
                <span style={{ color:'var(--text3)', marginLeft:'.15rem', display:'flex' }}><Icon name="chevron" size={16} /></span>
              </button>
              <div style={{ display:'flex', alignItems:'center', gap:'.65rem' }}>
                <div className="num" style={{ fontSize:'1.5rem', fontWeight:600, letterSpacing:'-.025em', color:'var(--text)' }}>
                  ${fmtPrice(price, asset?.category)}
                </div>
                <span className={`badge ${(asset?.change24h||0) >= 0 ? 'badge-green' : 'badge-red'}`} style={{ fontSize:'.78rem', height:26 }}>
                  {(asset?.change24h||0) >= 0 ? '+' : ''}{(asset?.change24h||0).toFixed(2)}%
                </span>
                <button type="button" className="icon-btn" onClick={() => setChartFullscreen(f => !f)} aria-label={chartFullscreen ? 'Exit fullscreen' : 'Fullscreen chart'} title={chartFullscreen ? 'Exit fullscreen' : 'Fullscreen chart'}>
                  <Icon name={chartFullscreen ? 'close' : 'expand'} size={16} />
                </button>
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
              <div className="section-title" style={{ marginBottom:'.35rem' }}>Start demo trading</div>
              <div style={{ color:'var(--text2)', fontSize:'.8125rem', marginBottom:'1rem', lineHeight:1.55 }}>Pick a virtual starting balance — no real funds involved. Reset anytime.</div>
              <div className="input-label">Starting balance ($10 – $10,000)</div>
              <input className="input mono" type="number" min="10" max="10000" value={demoStartAmount} onChange={e => setDemoStartAmount(e.target.value)} style={{ marginBottom:'1rem' }} />
              <button className="btn btn-primary btn-full" onClick={startDemo} disabled={demoStarting || !walletConnected}>
                {!walletConnected ? 'Sign up to start demo' : demoStarting ? 'Starting...' : 'Start Demo'}
              </button>
            </div>
          ) : (
          <div className="card">
            {demoMode && demoData?.demoModeEnabled && (
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'.75rem', padding:'.7rem .85rem', background:'var(--warning-bg)', border:'1px solid color-mix(in srgb, var(--warning) 28%, transparent)', borderRadius:12, marginBottom:'1.1rem' }}>
                <div>
                  <div style={{ fontSize:'.8125rem', fontWeight:600, color:'var(--warning)' }}>AlgoBot (Demo)</div>
                  <div style={{ fontSize:'.72rem', color:'var(--text2)' }}>Real signals, simulated on your demo balance</div>
                </div>
                <button type="button" role="switch" aria-checked={!!demoData.demoBotEnabled} aria-label="Demo AlgoBot"
                  className={`switch${demoData.demoBotEnabled ? ' on' : ''}`} onClick={() => toggleDemoBot(!demoData.demoBotEnabled)} />
              </div>
            )}
            {/* Trade mode toggle */}
            <div className="seg" role="group" aria-label="Trade mode" style={{ marginBottom:'1rem' }}>
              <button type="button" className={tradeMode === 'standard' ? 'active' : ''} onClick={() => setTradeMode('standard')}>Standard (Forex)</button>
              <button type="button" className={tradeMode === 'binary' ? 'active' : ''} onClick={() => setTradeMode('binary')}>Binary</button>
            </div>

            {tradeMode === 'binary' ? (<>
              {/* Binary: Up / Down */}
              <div className="side-toggle" role="group" aria-label="Prediction">
                <button type="button" className={direction === 'buy' ? 'on-buy' : ''} aria-pressed={direction === 'buy'} onClick={() => setDirection('buy')}>
                  ▲ UP
                </button>
                <button type="button" className={direction === 'sell' ? 'on-sell' : ''} aria-pressed={direction === 'sell'} onClick={() => setDirection('sell')}>
                  ▼ DOWN
                </button>
              </div>

              {/* Duration */}
              <div style={{ marginBottom:'1rem' }}>
                <div className="input-label">Duration</div>
                <div style={{ display:'flex', gap:'.4rem', flexWrap:'wrap' }}>
                  {BINARY_DURATIONS.map(d => (
                    <button key={d.seconds} type="button" className={`chip${binaryDuration === d.seconds ? ' chip-active' : ''}`}
                      onClick={() => setBinaryDuration(d.seconds)}>{d.label}</button>
                  ))}
                </div>
              </div>

              {/* Investment */}
              <div style={{ marginBottom:'1rem' }}>
                <div className="input-label">Investment (USDT)</div>
                <input className="input mono" type="number" placeholder="Min $1" value={binaryInvestment} onChange={e => setBinaryInvestment(e.target.value)} min="1" />
                <div style={{ display:'flex', gap:'.4rem', marginTop:'.5rem' }}>
                  {BINARY_PRESETS.map(amt => (
                    <button key={amt} type="button" className="chip pct-btn" onClick={() => setBinaryInvestment(String(amt))}>${amt}</button>
                  ))}
                </div>
              </div>

              {/* Binary summary */}
              {binaryInvestment && parseFloat(binaryInvestment) > 0 && (
                <div className="num" style={{ background:'var(--surface)', border:'1px solid var(--border)', borderRadius:12, padding:'.85rem .95rem', marginBottom:'1rem', fontSize:'.8125rem' }}>
                  <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.4rem' }}>
                    <span className="muted">Strike price</span>
                    <span className="mono">${fmtPrice(price, asset?.category)}</span>
                  </div>
                  <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.4rem' }}>
                    <span className="muted">Payout</span>
                    <span className="mono" style={{ color:'var(--accent)' }}>85%</span>
                  </div>
                  <div style={{ display:'flex', justifyContent:'space-between', paddingTop:'.4rem', borderTop:'1px solid var(--border)' }}>
                    <span className="muted">Potential profit</span>
                    <span className="mono" style={{ color:'var(--accent)' }}>+${(parseFloat(binaryInvestment) * 0.85).toFixed(2)}</span>
                  </div>
                </div>
              )}
            </>) : (<>
              {/* Standard: Buy / Sell */}
              <div className="side-toggle" role="group" aria-label="Trade direction">
                <button type="button" className={direction === 'buy' ? 'on-buy' : ''} aria-pressed={direction === 'buy'} onClick={() => setDirection('buy')}>
                  ▲ BUY
                </button>
                <button type="button" className={direction === 'sell' ? 'on-sell' : ''} aria-pressed={direction === 'sell'} onClick={() => setDirection('sell')}>
                  ▼ SELL
                </button>
              </div>

              {/* Amount — forex uses lot sizes, everything else uses USDT */}
              {isForexPair ? (
                <div style={{ marginBottom:'1rem' }}>
                  <div className="input-label">Lot size</div>
                  <input className="input mono" type="number" step={forexSpec?.lotStep || 0.01} min={forexSpec?.minLot || 0.01} max={forexSpec?.maxLot || 10}
                    value={lots} onChange={e => setLots(e.target.value)} />
                  <div style={{ display:'flex', gap:'.4rem', marginTop:'.5rem', flexWrap:'wrap' }}>
                    {LOT_PRESETS.map(l => (
                      <button key={l} type="button" className={`chip${parseFloat(lots) === l ? ' chip-active' : ''}`}
                        onClick={() => setLots(String(l))}>{l}</button>
                    ))}
                  </div>
                  {forexMargin > 0 && (
                    <div style={{ fontSize:'.75rem', color:'var(--text3)', marginTop:'.4rem' }}>
                      Margin required: <strong className="mono">${forexMargin.toLocaleString('en-US', { minimumFractionDigits:2, maximumFractionDigits:2 })}</strong> USDT
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ marginBottom:'1rem' }}>
                  <div className="input-label">Amount (USDT)</div>
                  <input className="input mono" type="number" placeholder="Min $10" value={amount} onChange={e => setAmount(e.target.value)} min="10" />
                  {walletConnected && (
                    <div style={{ display:'flex', gap:'.4rem', marginTop:'.5rem' }}>
                      {[25, 50, 75, 100].map(pct => (
                        <button key={pct} type="button" onClick={() => {
                          const availableBalance = demoMode ? (demoData?.demoBalance || 0) : balance;
                          setAmount(((availableBalance * pct) / 100).toFixed(2));
                        }}
                          className="chip pct-btn">
                          {pct === 100 ? 'Max' : `${pct}%`}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Stop Loss / Take Profit */}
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
              {((isForexPair && parseFloat(lots) > 0) || (!isForexPair && amount && parseFloat(amount) > 0)) && (
                <div className="num" style={{ background:'var(--surface)', border:'1px solid var(--border)', borderRadius:12, padding:'.85rem .95rem', marginBottom:'1rem', fontSize:'.8125rem' }}>
                  <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.4rem' }}>
                    <span className="muted">Entry price</span>
                    <span className="mono">${fmtPrice(displayPrice, asset?.category)}</span>
                  </div>
                  {isForexPair ? (<>
                    <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.4rem' }}>
                      <span className="muted">Lot size</span>
                      <span className="mono">{lots} ({((parseFloat(lots)||0) * (forexSpec?.contractSize||100000)).toLocaleString()} units)</span>
                    </div>
                    <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.4rem' }}>
                      <span className="muted">Margin</span>
                      <span className="mono">${forexMargin.toFixed(2)} USDT</span>
                    </div>
                    <div style={{ display:'flex', justifyContent:'space-between', paddingTop:'.4rem', borderTop:'1px solid var(--border)' }}>
                      <span className="muted">{asset?.category === 'metals' ? 'P&L per $1 move' : 'Pip value'}</span>
                      <span className="mono" style={{ color:'var(--accent)' }}>
                        {asset?.category === 'metals'
                          ? `$${((parseFloat(lots)||0) * (forexSpec?.contractSize||100)).toFixed(2)}`
                          : `$${forexSpec?.pipValue ? ((parseFloat(lots)||0) * forexSpec.pipValue).toFixed(2) : '~' + ((parseFloat(lots)||0) * 100000 * (forexSpec?.pipSize||0.0001) / price).toFixed(2)} /pip`
                        }
                      </span>
                    </div>
                  </>) : (<>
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
                  </>)}
                </div>
              )}
            </>)}

            {error && (
              <div className="alert alert-danger" role="alert"><Icon name="alert" size={16} /><div className="alert-body">{error}</div></div>
            )}
            {success && (
              <div className="alert alert-success" role="status"><Icon name="check" size={16} /><div className="alert-body">{success}</div></div>
            )}

            <button className={`btn ${direction==='buy' ? 'btn-buy' : 'btn-sell'} btn-full`}
              onClick={openTrade} disabled={loading || (walletConnected && !(price > 0))}>
              {loading ? <><span className="spinner" style={{width:14,height:14}} /> {tradeMode === 'binary' ? 'Placing...' : 'Opening...'}</>
                : walletConnected && !(price > 0) ? 'Price unavailable'
                : walletConnected
                  ? tradeMode === 'binary'
                    ? `${direction === 'buy' ? '\u25B2 UP' : '\u25BC DOWN'} ${selected}${demoMode ? ' (Demo)' : ''}`
                    : `${direction === 'buy' ? '\u25B2 BUY' : '\u25BC SELL'} ${selected}${demoMode ? ' (Demo)' : ''}`
                : 'Sign Up to Trade'}
            </button>

            <div style={{ marginTop:'.75rem', fontSize:'.72rem', color:'var(--text3)', textAlign:'center', lineHeight:'1.5' }}>
              {tradeMode === 'binary' ? '85% payout · Fixed risk' : 'Spread 0.3% · Prices sourced from live feeds'}
            </div>
          </div>
          )}
        </div>
      </div>

      {/* Open Positions — this is where you actually close a trade */}
      {walletConnected && (() => {
        return (
          <div className="card" style={{ padding:0, marginTop:'1.25rem', overflow:'hidden' }}>
            <div className="card-head">
              <span className="section-title">
                Open positions
                <span className="badge badge-neutral">{openPositions.length}</span>
                {demoMode && <span className="badge badge-yellow">Demo</span>}
              </span>
              {openPositions.length > 0 && (
                <button className="btn btn-danger btn-sm" disabled={closingAll} onClick={closeAllPositions}>
                  {closingAll ? 'Closing all...' : `Close all (${openPositions.length})`}
                </button>
              )}
            </div>
            {openPositions.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon"><Icon name="inbox" size={20} /></div>
                No open positions{demoMode ? ' in demo' : ''}.
              </div>
            ) : (
              <div className="table-wrap">
                <table className="rt">
                  <thead><tr><th>Asset</th><th>Direction</th><th>Entry</th><th>Current</th><th>Size</th><th>SL / TP</th><th>P&L</th><th></th></tr></thead>
                  <tbody>
                    {openPositions.map(t => {
                      const currentPx = t.currentPrice || assets[t.symbol]?.price || t.entryPrice || t.strikePrice;
                      let pnl;
                      if (t.tradeType === 'binary') {
                        pnl = t.pnl || 0;
                      } else if (t.lots && isForex(t.symbol) && currentPx && t.entryPrice) {
                        try { pnl = calculateForexPnL(t.symbol, t.direction, t.lots, t.entryPrice, currentPx); } catch (_) { pnl = t.pnl || 0; }
                      } else if (currentPx && t.entryPrice && t.amount) {
                        const diff = t.direction === 'buy' ? currentPx - t.entryPrice : t.entryPrice - currentPx;
                        pnl = (diff / t.entryPrice) * t.amount * (t.leverage || 1);
                      } else {
                        pnl = t.pnl || 0;
                      }
                      const basis = t.tradeType === 'binary' ? t.investment : t.amount;
                      const pnlPct = basis > 0 ? (pnl / basis) * 100 : 0;
                      return (
                      <tr key={t._id}>
                        <td data-label="Asset" style={{ fontWeight:600 }}>{t.symbol}</td>
                        <td data-label="Direction"><span className={`badge ${t.direction === 'buy' ? 'badge-green' : 'badge-red'}`}>{t.tradeType === 'binary' ? (t.direction === 'buy' ? 'UP' : 'DOWN') : t.direction?.toUpperCase()}</span>
                          {t.tradeType === 'binary' && <div style={{ fontSize:'.65rem', color:'var(--text3)' }}>Binary</div>}
                        </td>
                        <td data-label="Entry" className="mono">${fmtPrice(t.entryPrice || t.strikePrice, assets[t.symbol]?.category)}</td>
                        <td data-label="Current" className="mono">${fmtPrice(currentPx, assets[t.symbol]?.category)}</td>
                        <td data-label="Size" className="mono">
                          {t.lots ? `${t.lots} lot` : `$${(t.tradeType === 'binary' ? t.investment : t.amount)?.toFixed(2)}`}
                        </td>
                        <td data-label="SL / TP" className="mono" style={{ fontSize:'.75rem', color:'var(--text3)' }}>
                          {t.tradeType === 'binary' ? (
                            <span>{t.expiresAt ? new Date(t.expiresAt).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit', second:'2-digit' }) : '—'}</span>
                          ) : editingSltpId === t._id ? (
                            <div className="rt-edit" style={{ display:'flex', gap:'.35rem', alignItems:'center' }}>
                              <input className="input mono" value={editSl} onChange={e => setEditSl(e.target.value)} placeholder="SL" aria-label="Stop loss" style={{ width:84, minHeight:30, padding:'.3rem .5rem', fontSize:'.75rem' }} />
                              <input className="input mono" value={editTp} onChange={e => setEditTp(e.target.value)} placeholder="TP" aria-label="Take profit" style={{ width:84, minHeight:30, padding:'.3rem .5rem', fontSize:'.75rem' }} />
                              <button className="btn btn-primary btn-sm" disabled={savingSltp} onClick={() => saveSltp(t._id)}>{savingSltp ? '...' : 'Save'}</button>
                              <button className="icon-btn" aria-label="Cancel editing" onClick={() => setEditingSltpId('')}><Icon name="close" size={16} /></button>
                            </div>
                          ) : (
                            <span>
                              {t.stopLoss ? `SL $${t.stopLoss}` : '— SL'} / {t.takeProfit ? `TP $${t.takeProfit}` : '— TP'}{' '}
                              <button type="button" className="link-btn" style={{ fontSize:'.75rem', marginLeft:'.25rem' }} onClick={() => startEditSltp(t)}>Edit</button>
                            </span>
                          )}
                        </td>
                        <td data-label="P&L" className={`mono ${pnl >= 0 ? 'green' : 'red'}`}>
                          <div>{pnl >= 0 ? '+' : '-'}${Math.abs(pnl).toFixed(2)}</div>
                          <div style={{ fontSize:'.65rem', opacity:.75 }}>{pnlPct >= 0 ? '+' : ''}{pnlPct.toFixed(2)}%</div>
                        </td>
                        <td data-label="" className="rt-action">
                          {t.tradeType === 'binary' ? (
                            <span className="badge badge-yellow" style={{ fontSize:'.7rem' }}>Active</span>
                          ) : (
                            <button className="btn btn-secondary btn-sm"
                              onClick={() => closePosition(t._id)} disabled={closingId === t._id}>
                              {closingId === t._id ? '...' : 'Close'}
                            </button>
                          )}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {openPositions.length > 0 && (
              <div style={{ display:'grid', gridTemplateColumns:'repeat(4, 1fr)', gap:'1px', background:'var(--border)', borderTop:'1px solid var(--border)' }}>
                {[
                  { label: 'Balance', value: `$${currentBalance.toFixed(2)}`, color: 'var(--text)' },
                  { label: 'Equity', value: `$${equity.toFixed(2)}`, color: 'var(--text)' },
                  { label: 'Free Margin', value: `$${freeMargin.toFixed(2)}`, color: freeMargin >= 0 ? 'var(--text)' : 'var(--danger)' },
                  { label: 'Unrealized P&L', value: `${unrealizedPnl >= 0 ? '+' : ''}$${unrealizedPnl.toFixed(2)}`, color: unrealizedPnl >= 0 ? 'var(--accent)' : 'var(--danger)' },
                ].map(item => (
                  <div key={item.label} style={{ background:'var(--surface2)', padding:'.65rem .75rem', textAlign:'center' }}>
                    <div style={{ fontSize:'.65rem', color:'var(--text3)', textTransform:'uppercase', letterSpacing:'.04em', marginBottom:'.2rem' }}>{item.label}</div>
                    <div className="mono" style={{ fontSize:'.85rem', fontWeight:600, color: item.color }}>{item.value}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* Asset selector modal */}
      {assetModalOpen && (
        <div className="modal-overlay" onClick={() => setAssetModalOpen(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="asset-title" style={{ maxWidth: 560 }} onClick={e => e.stopPropagation()}>
            <div className="modal-hd" style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:'1rem' }}>
              <div>
                <div className="modal-title" id="asset-title">Select asset</div>
                <div className="modal-sub">Crypto, metals, stocks & forex — settled in USDT</div>
              </div>
              <button className="icon-btn" onClick={() => setAssetModalOpen(false)} aria-label="Close"><Icon name="close" size={18} /></button>
            </div>

            <div style={{ padding:'.9rem 1.5rem 0' }}>
              <div className="seg" role="group" aria-label="Asset category">
                {CATEGORIES.map(c => (
                  <button key={c} type="button" className={category === c ? 'active' : ''} aria-pressed={category === c} onClick={() => setCategory(c)}>
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div className="modal-body asset-list" style={{ paddingTop:'.75rem' }}>
              {filtered.length === 0 ? (
                <div className="empty-state">Loading prices...</div>
              ) : filtered.map(([symbol, a]) => (
                <button key={symbol} type="button" className={`asset-row${selected === symbol ? ' selected' : ''}`}
                  onClick={() => { setSelected(symbol); setAssetModalOpen(false); }}>
                  <AssetLogo symbol={symbol} category={a.category} fallbackText={a.icon} size={34} />
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ fontWeight:600, fontSize:'.875rem' }}>{a.symbol}</div>
                    <div style={{ fontSize:'.75rem', color:'var(--text3)' }}>{a.name}</div>
                  </div>
                  <div className="num asset-price" style={{ fontSize:'.85rem', fontWeight:600 }}>${fmtPrice(a.price, a.category)}</div>
                  <div className="num asset-change" style={{ fontSize:'.8rem', fontWeight:600, color: (a.change24h||0) >= 0 ? 'var(--accent)' : 'var(--danger)' }}>
                    {(a.change24h||0) >= 0 ? '+' : ''}{(a.change24h||0).toFixed(2)}%
                  </div>
                  <div className="num asset-spread" style={{ fontSize:'.75rem', color:'var(--text3)' }}>0.3%</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
