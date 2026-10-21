import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import Link from 'next/link';
import { ChartToolsStyles, DrawingToolbar, DrawingCanvas, useDrawings } from '../components/ChartDrawingTools';
import Icon from '../components/Icon';
import { isForex, FOREX_SPECS, calculateForexPnL, amountToLots, lotsToAmount, LOT_PRESETS } from '../lib/forexSpecs';

const DEMO_GUIDE_KEY = 'bfxm_demo_guide_dismissed';
import { PALETTE, intervalToSeconds } from '../lib/chartDrawings';
import { chartStreamUrl, isChartable, TRADINGVIEW_SYMBOLS } from '../lib/chartSources';
import { METAL_FUTURES } from '../lib/metalsSource';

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
const TIMEFRAMES = ['1m', '5m', '15m', '30m', '1h', '4h', '1d'];
const ORDER_TYPES = [
  { value: 'market', label: 'Market' },
  { value: 'buy_stop', label: 'Buy Stop' },
  { value: 'sell_stop', label: 'Sell Stop' },
  { value: 'buy_limit', label: 'Buy Limit' },
  { value: 'sell_limit', label: 'Sell Limit' },
];
const DEFAULT_PAYOUT_PERCENT = 85;

function formatCountdown(expiresAt) {
  const diff = new Date(expiresAt).getTime() - Date.now();
  if (diff <= 0) return 'Expired';
  const s = Math.floor(diff / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h > 0) return `${h}h ${m % 60}m ${s % 60}s`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

function BinaryCountdown({ expiresAt }) {
  const [text, setText] = useState(() => formatCountdown(expiresAt));
  useEffect(() => {
    const id = setInterval(() => setText(formatCountdown(expiresAt)), 1000);
    return () => clearInterval(id);
  }, [expiresAt]);
  const isUrgent = new Date(expiresAt).getTime() - Date.now() < 10000;
  return <span className="mono" style={{ color: isUrgent ? 'var(--danger)' : 'var(--warning)', fontWeight: 600, fontSize: '.75rem' }}>{text}</span>;
}

function readChartTheme() {
  const s = getComputedStyle(document.documentElement);
  const v = (name, fallback) => s.getPropertyValue(name).trim() || fallback;
  return {
    text: v('--text3', '#7C8597'), grid: v('--chart-grid', 'rgba(255,255,255,0.045)'), border: v('--border', '#1D232D'),
    up: v('--accent', '#00D4FF'), down: v('--danger', '#F75467'), label: v('--raised', '#1c2845'), font: v('--font-mono', 'monospace'),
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
        toolbar_bg: isDark ? '#06091a' : '#f3f5f9',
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

function PriceChart({ symbol, category, trades = [], onLivePrice }) {
  const containerRef = useRef(null);
  const chartRef = useRef(null);
  const seriesRef = useRef(null);
  const wsRef = useRef(null);
  const priceLinesRef = useRef([]);
  const [interval, setInterval_] = useState('15m');
  const [status, setStatus] = useState('loading');

  const timesRef = useRef([]);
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
          autoSize: true,
          handleScroll: { vertTouchDrag: false },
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
        if (t.status !== 'open') return;
        const color = t.direction === 'buy' ? up : down;
        const pnl = typeof t.pnl === 'number' ? t.pnl : 0;
        const pnlText = `${pnl >= 0 ? '+' : '-'}$${Math.abs(pnl).toFixed(2)}`;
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
  const router = useRouter();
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
  const [guideDismissed, setGuideDismissed] = useState(true);
  const [chartFullscreen, setChartFullscreen] = useState(false);
  const [tradeMode, setTradeMode] = useState('forex');
  const [binaryDuration, setBinaryDuration] = useState(60);
  const [binaryInvestment, setBinaryInvestment] = useState('');
  const [orderType, setOrderType] = useState('market');
  const [triggerPrice, setTriggerPrice] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingOrders, setPendingOrders] = useState([]);
  const [cancellingId, setCancellingId] = useState('');
  const [posTab, setPosTab] = useState('positions');
  const [tradePanel, setTradePanel] = useState(false);
  const [binaryPayoutPercent, setBinaryPayoutPercent] = useState(DEFAULT_PAYOUT_PERCENT);
  const [settledBinaryTrades, setSettledBinaryTrades] = useState([]);
  const [lotInputMode, setLotInputMode] = useState('lots');
  const [lotSize, setLotSize] = useState('0.01');
  const [spreadPercent, setSpreadPercent] = useState(0.3);
  const [lotEquityRatio, setLotEquityRatio] = useState(5);
  const [stopOutLevel, setStopOutLevel] = useState(50);
  const [lotSpreadPercent, setLotSpreadPercent] = useState(0.01);

  useEffect(() => {
    try { setGuideDismissed(localStorage.getItem(DEMO_GUIDE_KEY) === '1'); } catch (_) { setGuideDismissed(false); }
  }, []);

  useEffect(() => {
    if (router.isReady && router.query.asset) {
      const sym = String(router.query.asset).toUpperCase();
      if (sym) setSelected(sym);
    }
  }, [router.isReady, router.query.asset]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (confirmOpen) setConfirmOpen(false);
        else if (tradePanel) setTradePanel(false);
        else if (chartFullscreen) setChartFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chartFullscreen, confirmOpen, tradePanel]);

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
      if (typeof data.spreadPercent === 'number') setSpreadPercent(data.spreadPercent);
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
      const closed = (data.closedTrades || []).slice(0, 50);
      setUserTrades([...open, ...closed]);
      if (data.pendingOrders) setPendingOrders(data.pendingOrders);
      if (data.settledBinaryTrades) setSettledBinaryTrades(data.settledBinaryTrades);
    } catch (_) {}
  }, [walletAddress]);

  useEffect(() => {
    fetchPrices();
    fetchBalance();
    fetch('/api/trading-config').then(r => r.json()).then(d => {
      if (d.binaryPayoutPercent) setBinaryPayoutPercent(d.binaryPayoutPercent);
      if (d.spreadPercent) setSpreadPercent(d.spreadPercent);
      if (d.lotEquityRatio) setLotEquityRatio(d.lotEquityRatio);
      if (typeof d.stopOutLevelPercent === 'number') setStopOutLevel(d.stopOutLevelPercent);
      if (typeof d.lotSpreadPercent === 'number') setLotSpreadPercent(d.lotSpreadPercent);
    }).catch(() => {});
    const fast = setInterval(fetchBalance, 5000);
    const slow = setInterval(fetchPrices, 15000);
    return () => { clearInterval(fast); clearInterval(slow); };
  }, [fetchPrices, fetchBalance]);

  useEffect(() => { setLivePrice(null); }, [selected]);
  // Pending orders are real-money only; demo mode trades at market.
  useEffect(() => { if (demoMode) setOrderType('market'); }, [demoMode]);

  const asset = assets[selected];
  const assetSource = asset?.source;
  // Live metal ticks only while the server also prices it from Binance, so the
  // header never shows a price trades won't execute at.
  useEffect(() => {
    const futures = METAL_FUTURES[selected];
    if (!futures || assetSource !== 'binance_futures') return;
    let ws;
    let retry;
    let attempt = 0;
    let stopped = false;
    // Reconnect with backoff; while disconnected the header falls back to the
    // polled server price (marked stale when it is).
    const connect = () => {
      ws = new WebSocket(`wss://fstream.binance.com/market/ws/${futures.toLowerCase()}@miniTicker`);
      ws.onmessage = (msg) => {
        attempt = 0;
        try {
          const last = parseFloat(JSON.parse(msg.data).c);
          if (last > 0) setLivePrice(last);
        } catch (_) {}
      };
      ws.onclose = () => {
        setLivePrice(null);
        if (!stopped) retry = setTimeout(connect, Math.min(30000, 1000 * 2 ** attempt++));
      };
    };
    connect();
    return () => { stopped = true; clearTimeout(retry); ws.onmessage = null; ws.onclose = null; ws.close(); setLivePrice(null); };
  }, [selected, assetSource]);
  const price = (isChartable(asset?.category) && livePrice) || asset?.price || 0;
  const spreadPctOf = (sym) => assets[sym]?.spreadPercent ?? (isForex(sym) ? lotSpreadPercent : spreadPercent);
  // The setting is per side; the Buy-Sell gap a trader sees is twice that.
  const spreadGapPct = (sym) => +(spreadPctOf(sym) * 2).toFixed(4);
  const spreadFrac = spreadPctOf(selected) / 100;
  const bidPrice = price * (1 - spreadFrac);
  const askPrice = price * (1 + spreadFrac);
  const displayPrice = direction === 'buy' ? askPrice : bidPrice;
  const isStale = asset?.stale === true;
  // Positions are valued only at prices the server would trade on (the live
  // tick, or an executable server price) — never at a delayed or fallback quote.
  const usablePrice = (sym) => {
    if (sym === selected && isChartable(asset?.category) && livePrice) return livePrice;
    return assets[sym]?.executable ? assets[sym].price : 0;
  };
  const closingPrice = (t) => {
    const mid = usablePrice(t.symbol);
    if (!mid) return 0;
    const f = spreadPctOf(t.symbol) / 100;
    return t.direction === 'buy' ? mid * (1 - f) : mid * (1 + f);
  };
  const isForexPair = isForex(selected);
  const forexSpec = isForexPair ? FOREX_SPECS[selected] : null;
  // Gold/forex are traded in lots like on Exness; margin follows from the lot
  // size with the same $5-per-0.01-lot rule the server uses.
  const lotEntry = isForexPair && lotInputMode === 'lots';
  const tradeAmount = lotEntry ? lotsToAmount(parseFloat(lotSize) || 0) : (parseFloat(amount) || 0);
  const derivedLots = isForexPair ? amountToLots(tradeAmount) : 0;
  const estimatedPnl1Pct = tradeAmount * 0.01;
  // The server refuses gold/forex trades without a live feed; say so instead of
  // letting the order bounce.
  // (Crypto still executes on Binance's ticker when the display feed lags.)
  const tradingPaused = !!asset && asset.category !== 'crypto' && asset.executable === false;
  const spreadCost = isForexPair && derivedLots > 0 && askPrice > 0
    ? -calculateForexPnL(selected, 'buy', derivedLots, askPrice, bidPrice)
    : tradeAmount * (askPrice > 0 ? (askPrice - bidPrice) / askPrice : 0);
  const spreadLabel = forexSpec
    ? (asset?.category === 'metals' ? `$${(askPrice - bidPrice).toFixed(2)}` : `${((askPrice - bidPrice) / forexSpec.pipSize).toFixed(1)} pips`)
    : `${spreadGapPct(selected)}%`;

  const openPositions = demoMode ? (demoData?.openTrades || []) : userTrades.filter(t => t.status === 'open');
  // False while any open position has no usable price: totals would be a guess.
  const pricesComplete = openPositions.every(t => t.tradeType === 'binary' || closingPrice(t) > 0);
  const unrealizedPnl = openPositions.reduce((sum, t) => {
    if (t.tradeType === 'binary') return sum;
    const closePx = closingPrice(t);
    if (!closePx || !t.entryPrice) return sum;
    if (t.lots && isForex(t.symbol)) {
      return sum + calculateForexPnL(t.symbol, t.direction, t.lots, t.entryPrice, closePx);
    }
    const diff = t.direction === 'buy' ? closePx - t.entryPrice : t.entryPrice - closePx;
    return sum + (diff / t.entryPrice) * (t.amount || 0) * (t.leverage || 1);
  }, 0);
  // Exness account figures, matching the server's stop-out math: margin is what
  // open positions tie up (binary stakes are already spent, so not margin).
  const usedMargin = openPositions.reduce((sum, t) => sum + (t.tradeType === 'binary' ? 0 : (t.amount || 0)), 0);
  const currentBalance = demoMode ? (demoData?.demoBalance || 0) : balance;
  const accountBalance = currentBalance + usedMargin;
  const equity = accountBalance + unrealizedPnl;
  const freeMargin = equity - usedMargin;
  const marginLevel = usedMargin > 0 ? (equity / usedMargin) * 100 : null;
  // What the server lets you spend: free margin, but not unrealised profit.
  const spendable = currentBalance + Math.min(0, unrealizedPnl);
  // Largest lot the server will accept: equity cap, free margin and the
  // instrument's own max lot, whichever is smallest.
  const maxLots = pricesComplete && forexSpec
    ? Math.max(0, Math.min(Math.floor(equity / lotEquityRatio) / 100, amountToLots(Math.max(0, spendable)), forexSpec.maxLot))
    : 0;
  const money = (v) => (pricesComplete ? `$${v.toFixed(2)}` : '—');

  const filtered = Object.entries(assets).filter(([, a]) =>
    category === 'All' || a.category === category.toLowerCase()
  );

  const fmtPrice = (p, cat) => {
    if (cat === 'forex') return p > 100 ? p.toFixed(2) : p.toFixed(4);
    return p < 0.01 ? p.toFixed(6) : p < 1 ? p.toFixed(4) : p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const handleTradeClick = (dir) => {
    setDirection(dir);
    if (!walletConnected) { onConnect(); return; }
    if (tradingPaused && tradeMode !== 'binary') { setError(`Live ${selected} price unavailable — trading on ${selected} is paused until the feed is back.`); return; }
    if (demoMode && tradeMode === 'forex' && orderType !== 'market') { setError('Pending orders are not available in demo mode. Use a market order.'); return; }
    if (tradeMode === 'binary') {
      setTradePanel(true);
      return;
    }
    if (tradeMode === 'forex' && orderType === 'market') {
      setConfirmOpen(true);
    } else {
      setTradePanel(true);
    }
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
          setSuccess(`${demoMode ? '[DEMO] ' : ''}${direction === 'buy' ? 'UP' : 'DOWN'} ${selected} — $${inv} for ${BINARY_DURATIONS.find(d => d.seconds === binaryDuration)?.label || binaryDuration + 's'} ✓`);
          setBinaryInvestment('');
          setTradePanel(false);
          demoMode ? fetchDemo() : fetchBalance();
          setTimeout(() => setSuccess(''), 5000);
        } else { setError(data.error || 'Trade failed'); }
      } catch (e) { setError('Network error. Please try again.'); }
      setLoading(false);
      return;
    }

    if (orderType !== 'market') {
      return openPendingOrder();
    }

    if (!tradeAmount || tradeAmount < 5) { setError(isForexPair ? 'Minimum size is 0.01 lot' : 'Minimum trade amount is $5'); return; }
    setLoading(true); setError(''); setSuccess('');
    try {
      const endpoint = demoMode ? '/api/demo-trade' : '/api/open-trade';
      const body = demoMode
        ? { action: 'open', walletAddress, symbol: selected, direction, amount: tradeAmount, stopLoss: stopLoss || undefined, takeProfit: takeProfit || undefined }
        : { walletAddress, symbol: selected, direction, amount: tradeAmount, stopLoss: stopLoss || undefined, takeProfit: takeProfit || undefined };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.success) {
        const lotLabel = isForexPair && derivedLots > 0 ? ` (${derivedLots} lot)` : '';
        setSuccess(`${demoMode ? '[DEMO] ' : ''}${direction.toUpperCase()} ${selected}${lotLabel} opened at $${data.entryPrice?.toFixed(4)} ✓`);
        if (!lotEntry) setAmount('');
        setStopLoss(''); setTakeProfit('');
        setConfirmOpen(false);
        demoMode ? fetchDemo() : fetchBalance();
        setTimeout(() => setSuccess(''), 5000);
      } else {
        setError(data.error || 'Trade failed');
      }
    } catch (e) { setError('Network error. Please try again.'); }
    setLoading(false);
  };

  const openPendingOrder = async () => {
    if (demoMode) { setError('Pending orders are not available in demo mode. Use a market order.'); return; }
    const trigger = parseFloat(triggerPrice);
    if (!trigger || trigger <= 0) { setError('Enter a trigger price'); return; }
    setLoading(true); setError(''); setSuccess('');
    try {
      const res = await fetch('/api/pending-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          symbol: selected,
          orderType,
          triggerPrice: trigger,
          amount: tradeAmount,
          demo: demoMode,
          stopLoss: stopLoss || undefined,
          takeProfit: takeProfit || undefined,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setSuccess(data.message || 'Pending order placed');
        setTriggerPrice('');
        setTradePanel(false);
        fetchBalance();
        setTimeout(() => setSuccess(''), 5000);
      } else {
        setError(data.error || 'Failed to place order');
      }
    } catch (e) { setError('Network error.'); }
    setLoading(false);
  };

  const cancelPendingOrder = async (orderId) => {
    setCancellingId(orderId);
    try {
      const res = await fetch('/api/pending-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cancel', orderId }),
      });
      const data = await res.json();
      if (data.success) { fetchBalance(); }
      else { setError(data.error || 'Failed to cancel order'); }
    } catch (e) { setError('Network error.'); }
    setCancellingId('');
  };

  const closePosition = async (tradeId) => {
    setClosingId(tradeId);
    try {
      const endpoint = demoMode ? '/api/demo-trade' : '/api/close-trade';
      const body = demoMode ? { action: 'close', walletAddress, tradeId } : { walletAddress, tradeId };
      const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (data.success) {
        setSuccess(data.message || `Closed ✓ ${data.pnl !== undefined ? (data.pnl >= 0 ? '+' : '') + '$' + data.pnl.toFixed(2) : ''}`);
        demoMode ? fetchDemo() : fetchBalance();
        setTimeout(() => setSuccess(''), 5000);
      } else {
        setError(data.error || 'Could not close position.');
      }
    } catch (e) { setError('Network error. Please try again.'); }
    setClosingId('');
  };

  const closeAllPositions = async () => {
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

      {/* Compact top bar: asset + price + account info */}
      <div className="trade-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', minWidth: 0 }}>
          <button type="button" onClick={() => setAssetModalOpen(true)} className="asset-trigger" aria-haspopup="dialog">
            <AssetLogo symbol={selected} category={asset?.category} fallbackText={asset?.icon} size={28} />
            <span style={{ fontWeight: 700, fontSize: '.9rem' }}>{selected}</span>
            <Icon name="chevron" size={14} />
          </button>
          <span className="mono" style={{ fontSize: '1.25rem', fontWeight: 700, letterSpacing: '-.02em', opacity: asset?.stale ? 0.55 : 1 }}>${fmtPrice(price, asset?.category)}</span>
          {asset?.change24h != null ? (
            <span className={`badge ${asset.change24h >= 0 ? 'badge-green' : 'badge-red'}`} style={{ fontSize: '.72rem', height: 22 }}>
              {asset.change24h >= 0 ? '+' : ''}{asset.change24h.toFixed(2)}%
            </span>
          ) : (
            <span className="badge badge-neutral" style={{ fontSize: '.72rem', height: 22 }}>—</span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem', flexShrink: 0, flexWrap: 'wrap' }}>
          <button type="button" className={`pill pill-sm${demoMode ? ' warn' : ''}`} onClick={() => setDemoMode(m => !m)}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: demoMode ? 'var(--warning)' : 'var(--text3)' }} />
            {demoMode ? 'Demo' : 'Live'}
          </button>
          {walletConnected && !demoMode && (
            <>
              <span className="pill pill-sm">Bal <strong className="mono">${accountBalance.toFixed(2)}</strong></span>
              <span className="pill pill-sm">Eq <strong className="mono">{money(equity)}</strong></span>
              {openPositions.length > 0 && (
                <span className={`pill pill-sm${unrealizedPnl >= 0 ? '' : ' warn'}`}>
                  P&L <strong className="mono" style={{ color: unrealizedPnl >= 0 ? 'var(--accent)' : 'var(--danger)' }}>{pricesComplete ? `${unrealizedPnl >= 0 ? '+' : ''}${unrealizedPnl.toFixed(2)}` : '—'}</strong>
                </span>
              )}
            </>
          )}
          {walletConnected && demoMode && demoData?.demoModeEnabled && (
            <span className="pill pill-sm warn">Demo <strong className="mono">${(demoData.demoBalance || 0).toFixed(2)}</strong></span>
          )}
          <button type="button" className="icon-btn" onClick={() => setChartFullscreen(f => !f)} title={chartFullscreen ? 'Exit fullscreen' : 'Fullscreen'}>
            <Icon name={chartFullscreen ? 'close' : 'expand'} size={15} />
          </button>
          <button type="button" className="icon-btn" onClick={fetchPrices} title="Refresh prices">
            <Icon name="refresh" size={14} className={refreshing ? 'spin' : undefined} />
          </button>
        </div>
      </div>

      {demoMode && (
        <div className="demo-banner" style={{ margin: 0, borderRadius: 0 }}>
          <Icon name="info" size={16} />
          <span><strong>Demo mode.</strong> Practice with virtual funds.</span>
          {walletConnected && demoData?.demoModeEnabled && (
            <Link href="/wallet?tab=deposit" className="demo-banner-cta">Deposit to trade real <Icon name="arrow" size={13} /></Link>
          )}
        </div>
      )}

      {/* Chart — fills available viewport */}
      <div className={`chart-main${chartFullscreen ? ' chart-fullscreen' : ''}`} style={{ padding: 0, overflow: 'hidden', background: 'var(--surface)', borderBottom: '1px solid var(--border)' }}>
        <PriceChart symbol={selected} category={asset?.category} trades={(demoMode ? [...(demoData?.openTrades||[]), ...(demoData?.closedTrades||[])] : userTrades).filter(t => t.symbol === selected)} onLivePrice={setLivePrice} />
      </div>

      {(isStale || tradingPaused) && (
        <div style={{ padding: '.35rem .75rem', background: 'rgba(247,84,103,0.12)', borderBottom: '1px solid var(--danger)', fontSize: '.72rem', color: 'var(--danger)', textAlign: 'center', fontWeight: 600 }}>
          {tradingPaused
            ? `Live ${selected} price unavailable — trading on ${selected} is paused until the feed is back. Open positions are safe.`
            : 'Price data may be stale — use caution when trading'}
        </div>
      )}

      {/* Trade bar: order type + SELL / BUY buttons with bid/ask prices */}
      <div className="trade-bar">
        <div className="trade-bar-left">
          {/* Trade mode toggle */}
          <div className="seg seg-sm" role="group" aria-label="Trade mode">
            <button type="button" className={tradeMode === 'forex' ? 'active' : ''} onClick={() => setTradeMode('forex')}>Forex</button>
            <button type="button" className={tradeMode === 'binary' ? 'active' : ''} onClick={() => setTradeMode('binary')}>Binary</button>
          </div>
          {tradeMode === 'forex' && (
            <select className="order-type-select" value={demoMode ? 'market' : orderType} onChange={e => setOrderType(e.target.value)}>
              {ORDER_TYPES.filter(ot => !demoMode || ot.value === 'market').map(ot => <option key={ot.value} value={ot.value}>{ot.label}</option>)}
            </select>
          )}
          {tradeMode === 'forex' && (
            <div className="lot-input-row">
              {isForexPair ? (
                <>
                  <div className="seg seg-xs" role="group" aria-label="Input mode" style={{ flexShrink: 0 }}>
                    <button type="button" className={lotInputMode === 'usd' ? 'active' : ''} onClick={() => setLotInputMode('usd')}>USD</button>
                    <button type="button" className={lotInputMode === 'lots' ? 'active' : ''} onClick={() => setLotInputMode('lots')}>Lots</button>
                  </div>
                  {lotInputMode === 'usd' ? (
                    <>
                      <input className="input mono lot-mini-input" type="number" placeholder="Min $5"
                        value={amount} onChange={e => setAmount(e.target.value)} min="5" />
                      {derivedLots > 0 && (
                        <span className="mono" style={{ fontSize: '.65rem', color: 'var(--accent)', whiteSpace: 'nowrap' }}>{derivedLots} lot</span>
                      )}
                    </>
                  ) : (
                    <>
                      <button type="button" className="icon-btn" aria-label="Decrease lot size"
                        onClick={() => setLotSize(l => (Math.max(0.01, Math.round(((parseFloat(l) || 0) - 0.01) * 100) / 100)).toFixed(2))}>−</button>
                      <input className="input mono lot-mini-input" type="number" placeholder="0.01" step="0.01"
                        value={lotSize} onChange={e => setLotSize(e.target.value)} min="0.01" />
                      <button type="button" className="icon-btn" aria-label="Increase lot size"
                        onClick={() => setLotSize(l => (Math.round(((parseFloat(l) || 0) + 0.01) * 100) / 100).toFixed(2))}>+</button>
                      <span style={{ fontSize: '.72rem', color: 'var(--text3)', whiteSpace: 'nowrap' }}>lot</span>
                      {tradeAmount > 0 && <span className="mono" style={{ fontSize: '.65rem', color: 'var(--text3)', whiteSpace: 'nowrap' }}>margin ${tradeAmount}</span>}
                      {maxLots > 0 && <span className="mono" style={{ fontSize: '.6rem', color: 'var(--text3)', whiteSpace: 'nowrap' }}>max {maxLots.toFixed(2)}</span>}
                    </>
                  )}
                </>
              ) : (
                <>
                  <span style={{ fontSize: '.72rem', color: 'var(--text3)' }}>USDT</span>
                  <input className="input mono lot-mini-input" type="number" placeholder="Min $5"
                    value={amount} onChange={e => setAmount(e.target.value)} min="5" />
                </>
              )}
            </div>
          )}
        </div>
        <div className="trade-bar-buttons">
          {tradeMode === 'binary' ? (
            <>
              <button className="btn btn-sell trade-btn" onClick={() => handleTradeClick('sell')} disabled={loading || !price}>
                <span className="trade-btn-label">{'▼'} DOWN</span>
                <span className="trade-btn-price mono">${fmtPrice(price, asset?.category)}</span>
              </button>
              <button className="btn btn-buy trade-btn" onClick={() => handleTradeClick('buy')} disabled={loading || !price}>
                <span className="trade-btn-label">{'▲'} UP</span>
                <span className="trade-btn-price mono">${fmtPrice(price, asset?.category)}</span>
              </button>
            </>
          ) : (
            <>
              <button className="btn btn-sell trade-btn" onClick={() => handleTradeClick('sell')} disabled={loading || !price || tradingPaused}>
                <span className="trade-btn-label">Sell</span>
                <span className="trade-btn-price mono">{tradingPaused ? '—' : `$${fmtPrice(bidPrice, asset?.category)}`}</span>
              </button>
              {price > 0 && !tradingPaused && (
                <span className="mono" title="Spread: difference between the Buy and Sell price"
                  style={{ fontSize: '.65rem', color: 'var(--text3)', alignSelf: 'center', whiteSpace: 'nowrap', padding: '0 .15rem' }}>
                  {spreadLabel}
                </span>
              )}
              <button className="btn btn-buy trade-btn" onClick={() => handleTradeClick('buy')} disabled={loading || !price || tradingPaused}>
                <span className="trade-btn-label">Buy</span>
                <span className="trade-btn-price mono">{tradingPaused ? '—' : `$${fmtPrice(askPrice, asset?.category)}`}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Alerts */}
      {error && (
        <div className="alert alert-danger" role="alert" style={{ margin: '0 0 0', borderRadius: 0 }}><Icon name="alert" size={16} /><div className="alert-body">{error}</div>
          <button type="button" className="icon-btn" onClick={() => setError('')} style={{ marginLeft: 'auto', flexShrink: 0 }}><Icon name="close" size={14} /></button>
        </div>
      )}
      {success && (
        <div className="alert alert-success" role="status" style={{ margin: '0 0 0', borderRadius: 0 }}><Icon name="check" size={16} /><div className="alert-body">{success}</div>
          <button type="button" className="icon-btn" onClick={() => setSuccess('')} style={{ marginLeft: 'auto', flexShrink: 0 }}><Icon name="close" size={14} /></button>
        </div>
      )}

      {/* Positions / Pending / History tabs */}
      {walletConnected && (() => {
        const forexPositions = openPositions.filter(t => t.tradeType !== 'binary');
        const binaryPositions = openPositions.filter(t => t.tradeType === 'binary');
        const closedForexTrades = userTrades.filter(t => t.status === 'closed' && t.tradeType !== 'binary');
        const allHistoryTrades = [...closedForexTrades, ...settledBinaryTrades].sort((a, b) => new Date(b.closedAt || 0) - new Date(a.closedAt || 0)).slice(0, 50);

        return (
        <div style={{ margin: '0' }}>
          <div className="pos-tabs">
            <button type="button" className={posTab === 'positions' ? 'active' : ''} onClick={() => setPosTab('positions')}>
              Positions <span className="badge badge-neutral" style={{ marginLeft: 4 }}>{openPositions.length}</span>
            </button>
            <button type="button" className={posTab === 'pending' ? 'active' : ''} onClick={() => setPosTab('pending')}>
              Pending <span className="badge badge-neutral" style={{ marginLeft: 4 }}>{pendingOrders.length}</span>
            </button>
            <button type="button" className={posTab === 'history' ? 'active' : ''} onClick={() => setPosTab('history')}>
              History
            </button>
            {openPositions.length > 0 && posTab === 'positions' && forexPositions.length > 0 && (
              <button className="btn btn-danger btn-sm" disabled={closingAll} onClick={closeAllPositions} style={{ marginLeft: 'auto' }}>
                {closingAll ? 'Closing...' : 'Close all'}
              </button>
            )}
          </div>

          {posTab === 'positions' && (
            <>
              {openPositions.length === 0 ? (
                <div className="empty-state" style={{ padding: '2rem 1rem' }}>
                  <div className="empty-icon"><Icon name="inbox" size={20} /></div>
                  No open positions{demoMode ? ' in demo' : ''}.
                </div>
              ) : (
                <>
                  {/* Forex positions */}
                  {forexPositions.length > 0 && (
                    <div className="table-wrap">
                      <div style={{ padding: '.5rem .75rem', fontSize: '.72rem', fontWeight: 600, color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '.05em', background: 'var(--surface2)', borderBottom: '1px solid var(--border)' }}>
                        Forex Positions ({forexPositions.length})
                      </div>
                      <table className="rt">
                        <thead><tr><th>Symbol</th><th>Type</th><th>Volume</th><th>Open price</th><th>Current price</th><th>S/L / T/P</th><th>Profit</th><th></th></tr></thead>
                        <tbody>
                          {forexPositions.map(t => {
                            const currentPx = closingPrice(t);
                            // No usable live price: show "—", not a P&L from a stale quote.
                            let pnl = null;
                            if (t.lots && isForex(t.symbol) && currentPx && t.entryPrice) {
                              try { pnl = calculateForexPnL(t.symbol, t.direction, t.lots, t.entryPrice, currentPx); } catch (_) { pnl = null; }
                            } else if (currentPx && t.entryPrice && t.amount) {
                              const diff = t.direction === 'buy' ? currentPx - t.entryPrice : t.entryPrice - currentPx;
                              pnl = (diff / t.entryPrice) * t.amount * (t.leverage || 1);
                            }
                            const pnlPct = pnl !== null && t.amount > 0 ? (pnl / t.amount) * 100 : 0;
                            return (
                            <tr key={t._id}>
                              <td data-label="Symbol" style={{ fontWeight: 600 }}>{t.symbol}</td>
                              <td data-label="Type"><span className={`badge ${t.direction === 'buy' ? 'badge-green' : 'badge-red'}`}>{t.direction === 'buy' ? 'Buy' : 'Sell'}</span></td>
                              <td data-label="Volume" className="mono">
                                {t.lots ? `${t.lots} lot` : `$${t.amount?.toFixed(2)}`}
                              </td>
                              <td data-label="Open price" className="mono">${fmtPrice(t.entryPrice, assets[t.symbol]?.category)}</td>
                              <td data-label="Current price" className="mono">{currentPx ? `$${fmtPrice(currentPx, assets[t.symbol]?.category)}` : '—'}</td>
                              <td data-label="S/L / T/P" className="mono" style={{ fontSize: '.75rem', color: 'var(--text3)' }}>
                                {editingSltpId === t._id ? (
                                  <div className="rt-edit" style={{ display: 'flex', gap: '.35rem', alignItems: 'center' }}>
                                    <input className="input mono" value={editSl} onChange={e => setEditSl(e.target.value)} placeholder="SL" aria-label="Stop loss" style={{ width: 84, minHeight: 30, padding: '.3rem .5rem', fontSize: '.75rem' }} />
                                    <input className="input mono" value={editTp} onChange={e => setEditTp(e.target.value)} placeholder="TP" aria-label="Take profit" style={{ width: 84, minHeight: 30, padding: '.3rem .5rem', fontSize: '.75rem' }} />
                                    <button className="btn btn-primary btn-sm" disabled={savingSltp} onClick={() => saveSltp(t._id)}>{savingSltp ? '...' : 'Save'}</button>
                                    <button className="icon-btn" aria-label="Cancel" onClick={() => setEditingSltpId('')}><Icon name="close" size={16} /></button>
                                  </div>
                                ) : (
                                  <span>
                                    {t.stopLoss ? `SL $${t.stopLoss}` : '— SL'} / {t.takeProfit ? `TP $${t.takeProfit}` : '— TP'}{' '}
                                    <button type="button" className="link-btn" style={{ fontSize: '.75rem', marginLeft: '.25rem' }} onClick={() => startEditSltp(t)}>Edit</button>
                                  </span>
                                )}
                              </td>
                              <td data-label="Profit" className={`mono ${pnl === null ? '' : pnl >= 0 ? 'green' : 'red'}`}>
                                {pnl === null ? (
                                  <div title="No live price right now">—</div>
                                ) : (
                                  <>
                                    <div>{pnl >= 0 ? '+' : '-'}${Math.abs(pnl).toFixed(2)}</div>
                                    <div style={{ fontSize: '.65rem', opacity: .75 }}>{pnlPct >= 0 ? '+' : ''}{pnlPct.toFixed(2)}%</div>
                                  </>
                                )}
                              </td>
                              <td data-label="" className="rt-action">
                                <button className="btn btn-secondary btn-sm"
                                  onClick={() => closePosition(t._id)} disabled={closingId === t._id}>
                                  {closingId === t._id ? '...' : 'Close'}
                                </button>
                              </td>
                            </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Binary positions */}
                  {binaryPositions.length > 0 && (
                    <div className="table-wrap">
                      <div style={{ padding: '.5rem .75rem', fontSize: '.72rem', fontWeight: 600, color: 'var(--warning)', textTransform: 'uppercase', letterSpacing: '.05em', background: 'var(--surface2)', borderBottom: '1px solid var(--border)', borderTop: forexPositions.length > 0 ? '1px solid var(--border)' : 'none' }}>
                        Binary Trades ({binaryPositions.length})
                      </div>
                      <table className="rt">
                        <thead><tr><th>Asset</th><th>Dir</th><th>Strike</th><th>Current</th><th>Investment</th><th>Countdown</th><th>Potential</th><th></th></tr></thead>
                        <tbody>
                          {binaryPositions.map(t => {
                            const currentPx = t.currentPrice || assets[t.symbol]?.price || t.strikePrice;
                            const isWinning = (t.direction === 'buy' && currentPx > t.strikePrice) || (t.direction === 'sell' && currentPx < t.strikePrice);
                            const payout = t.payoutPercent || binaryPayoutPercent;
                            return (
                            <tr key={t._id}>
                              <td data-label="Asset" style={{ fontWeight: 600 }}>{t.symbol}</td>
                              <td data-label="Dir"><span className={`badge ${t.direction === 'buy' ? 'badge-green' : 'badge-red'}`}>{t.direction === 'buy' ? 'UP' : 'DOWN'}</span></td>
                              <td data-label="Strike" className="mono">${fmtPrice(t.strikePrice || t.entryPrice, assets[t.symbol]?.category)}</td>
                              <td data-label="Current" className="mono" style={{ color: isWinning ? 'var(--accent)' : 'var(--danger)' }}>${fmtPrice(currentPx, assets[t.symbol]?.category)}</td>
                              <td data-label="Investment" className="mono">${t.investment?.toFixed(2)}</td>
                              <td data-label="Countdown">
                                {t.expiresAt ? <BinaryCountdown expiresAt={t.expiresAt} /> : '—'}
                              </td>
                              <td data-label="Potential" className="mono">
                                <div style={{ color: 'var(--accent)', fontSize: '.8rem' }}>+${(t.investment * (payout / 100)).toFixed(2)}</div>
                                <div style={{ fontSize: '.65rem', color: 'var(--text3)' }}>{payout}% payout</div>
                              </td>
                              <td data-label="" className="rt-action">
                                <span className={`badge ${isWinning ? 'badge-green' : 'badge-red'}`} style={{ fontSize: '.7rem' }}>
                                  {isWinning ? 'Winning' : 'Losing'}
                                </span>
                              </td>
                            </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
              {openPositions.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '1px', background: 'var(--border)', borderTop: '1px solid var(--border)' }}>
                  {[
                    { label: 'Balance', value: `$${accountBalance.toFixed(2)}`, color: 'var(--text)' },
                    { label: 'Equity', value: money(equity), color: 'var(--text)' },
                    { label: 'Margin', value: `$${usedMargin.toFixed(2)}`, color: 'var(--text)' },
                    { label: 'Free margin', value: money(freeMargin), color: freeMargin >= 0 ? 'var(--text)' : 'var(--danger)' },
                    { label: `Margin level (stop-out ${stopOutLevel}%)`, value: marginLevel === null || !pricesComplete ? '—' : `${marginLevel.toFixed(2)}%`, color: marginLevel !== null && marginLevel < 100 ? 'var(--danger)' : 'var(--text)' },
                    { label: 'Profit', value: pricesComplete ? `${unrealizedPnl >= 0 ? '+' : ''}$${unrealizedPnl.toFixed(2)}` : '—', color: unrealizedPnl >= 0 ? 'var(--accent)' : 'var(--danger)' },
                  ].map(item => (
                    <div key={item.label} style={{ background: 'var(--surface2)', padding: '.65rem .75rem', textAlign: 'center' }}>
                      <div style={{ fontSize: '.65rem', color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: '.2rem' }}>{item.label}</div>
                      <div className="mono" style={{ fontSize: '.85rem', fontWeight: 600, color: item.color }}>{item.value}</div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {posTab === 'pending' && (
            <>
              {pendingOrders.length === 0 ? (
                <div className="empty-state" style={{ padding: '2rem 1rem' }}>
                  <div className="empty-icon"><Icon name="inbox" size={20} /></div>
                  No pending orders.
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="rt">
                    <thead><tr><th>Asset</th><th>Type</th><th>Trigger</th><th>Size</th><th>SL / TP</th><th>Created</th><th></th></tr></thead>
                    <tbody>
                      {pendingOrders.map(o => (
                        <tr key={o._id}>
                          <td data-label="Asset" style={{ fontWeight: 600 }}>{o.symbol}</td>
                          <td data-label="Type">
                            <span className={`badge ${o.direction === 'buy' ? 'badge-green' : 'badge-red'}`}>
                              {o.orderType.replace('_', ' ').toUpperCase()}
                            </span>
                          </td>
                          <td data-label="Trigger" className="mono">${fmtPrice(o.triggerPrice, assets[o.symbol]?.category)}</td>
                          <td data-label="Size" className="mono">
                            {o.lots ? `${o.lots} lot` : `$${o.amount?.toFixed(2)}`}
                          </td>
                          <td data-label="SL / TP" className="mono" style={{ fontSize: '.75rem', color: 'var(--text3)' }}>
                            {o.stopLoss ? `SL $${o.stopLoss}` : '—'} / {o.takeProfit ? `TP $${o.takeProfit}` : '—'}
                          </td>
                          <td data-label="Created" style={{ fontSize: '.75rem', color: 'var(--text3)' }}>
                            {new Date(o.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </td>
                          <td data-label="" className="rt-action">
                            <button className="btn btn-danger btn-sm" onClick={() => cancelPendingOrder(o._id)} disabled={cancellingId === o._id}>
                              {cancellingId === o._id ? '...' : 'Cancel'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {posTab === 'history' && (
            <>
              {allHistoryTrades.length === 0 ? (
                <div className="empty-state" style={{ padding: '2rem 1rem' }}>
                  <div className="empty-icon"><Icon name="inbox" size={20} /></div>
                  No completed trades yet{demoMode ? ' in demo' : ''}.
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="rt">
                    <thead><tr><th>Asset</th><th>Type</th><th>Dir</th><th>Entry</th><th>Exit</th><th>Size</th><th>P&L</th><th>Closed</th></tr></thead>
                    <tbody>
                      {allHistoryTrades.map(t => {
                        const isBinary = t.tradeType === 'binary';
                        const pnl = t.pnl || 0;
                        const basis = isBinary ? t.investment : t.amount;
                        const pnlPct = basis > 0 ? (pnl / basis) * 100 : 0;
                        return (
                        <tr key={t._id}>
                          <td data-label="Asset" style={{ fontWeight: 600 }}>{t.symbol}</td>
                          <td data-label="Type">
                            <span className={`badge ${isBinary ? 'badge-yellow' : 'badge-neutral'}`} style={{ fontSize: '.68rem' }}>
                              {isBinary ? 'Binary' : 'Forex'}
                            </span>
                          </td>
                          <td data-label="Dir">
                            <span className={`badge ${t.direction === 'buy' ? 'badge-green' : 'badge-red'}`}>
                              {isBinary ? (t.direction === 'buy' ? 'UP' : 'DOWN') : t.direction?.toUpperCase()}
                            </span>
                          </td>
                          <td data-label="Entry" className="mono">${fmtPrice(t.entryPrice || t.strikePrice, assets[t.symbol]?.category)}</td>
                          <td data-label="Exit" className="mono">${fmtPrice(t.exitPrice, assets[t.symbol]?.category)}</td>
                          <td data-label="Size" className="mono">
                            {isBinary ? `$${t.investment?.toFixed(2)}` : (t.lots ? `${t.lots} lot` : `$${t.amount?.toFixed(2)}`)}
                          </td>
                          <td data-label="P&L" className={`mono ${pnl >= 0 ? 'green' : 'red'}`}>
                            <div>{pnl >= 0 ? '+' : '-'}${Math.abs(pnl).toFixed(2)}</div>
                            <div style={{ fontSize: '.65rem', opacity: .75 }}>
                              {isBinary ? (t.result === 'win' ? 'Won' : 'Lost') : `${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%`}
                            </div>
                          </td>
                          <td data-label="Closed" style={{ fontSize: '.75rem', color: 'var(--text3)' }}>
                            {t.closedAt ? new Date(t.closedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
        );
      })()}

      {/* Demo guide (collapsed) */}
      {demoMode && walletConnected && !guideDismissed && (() => {
        const started = !!demoData?.demoModeEnabled;
        const traded = ((demoData?.openTrades?.length || 0) + (demoData?.closedTrades?.length || 0)) > 0;
        const closed = (demoData?.closedTrades?.length || 0) > 0;
        const steps = [
          { done: started, label: 'Start demo mode', hint: 'Pick a virtual balance to practice with.' },
          { done: traded, label: 'Open your first trade', hint: 'Choose an asset, pick Buy or Sell.' },
          { done: closed, label: 'Close it and see your result', hint: 'P&L moves live — close to lock it in.' },
        ];
        const allDone = steps.every(s => s.done);
        return (
          <div className="card" style={{ margin: '.75rem 0 0' }}>
            <button type="button" className="icon-btn" onClick={dismissGuide} aria-label="Dismiss" style={{ float: 'right' }}><Icon name="close" size={16} /></button>
            {allDone ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '.75rem', flexWrap: 'wrap' }}>
                <div className="icon-tile"><Icon name="check" size={18} /></div>
                <div style={{ flex: '1 1 200px', fontSize: '.8125rem' }}>
                  <div style={{ fontWeight: 600, marginBottom: '.15rem' }}>First demo trade done!</div>
                  <div style={{ color: 'var(--text2)', fontSize: '.75rem' }}>Real trading works the same — deposit USDT when ready.</div>
                </div>
                <Link href="/wallet?tab=deposit" className="btn btn-primary btn-sm">Deposit USDT</Link>
              </div>
            ) : (
              <>
                <div className="section-title" style={{ marginBottom: '.5rem' }}>Quick start</div>
                <div className="demo-steps">
                  {steps.map((s, i) => (
                    <div key={i} className={`demo-step${s.done ? ' done' : ''}`}>
                      <span className="demo-step-mark">{s.done ? <Icon name="check" size={13} /> : i + 1}</span>
                      <div><div className="demo-step-label">{s.label}</div><div className="demo-step-hint">{s.hint}</div></div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        );
      })()}

      {/* Demo start panel */}
      {demoMode && !demoData?.demoModeEnabled && walletConnected && (
        <div className="card" style={{ margin: '.75rem 0 0', maxWidth: 400 }}>
          <div className="section-title" style={{ marginBottom: '.35rem' }}>Start demo trading</div>
          <div style={{ color: 'var(--text2)', fontSize: '.8125rem', marginBottom: '.75rem' }}>Pick a virtual starting balance.</div>
          <div className="input-label">Starting balance ($10 – $10,000)</div>
          <input className="input mono" type="number" min="10" max="10000" value={demoStartAmount} onChange={e => setDemoStartAmount(e.target.value)} style={{ marginBottom: '.75rem' }} />
          <button className="btn btn-primary btn-full" onClick={startDemo} disabled={demoStarting || !walletConnected}>
            {demoStarting ? 'Starting...' : 'Start Demo'}
          </button>
        </div>
      )}

      {/* Order confirmation modal (market orders) */}
      {confirmOpen && (
        <div className="modal-overlay" onClick={() => setConfirmOpen(false)}>
          <div className="modal" role="dialog" aria-modal="true" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
            <div className="modal-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="modal-title">{direction === 'buy' ? 'Buy' : 'Sell'} {selected}{demoMode ? ' (Demo)' : ''}</div>
              <button className="icon-btn" onClick={() => setConfirmOpen(false)}><Icon name="close" size={18} /></button>
            </div>
            <div className="modal-body">
              {isForexPair ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginBottom: '.35rem' }}>
                    <div className="input-label" style={{ margin: 0 }}>Volume</div>
                    <div className="seg seg-xs" role="group" aria-label="Input mode">
                      <button type="button" className={lotInputMode === 'lots' ? 'active' : ''} onClick={() => setLotInputMode('lots')}>Lots</button>
                      <button type="button" className={lotInputMode === 'usd' ? 'active' : ''} onClick={() => setLotInputMode('usd')}>USD</button>
                    </div>
                  </div>
                  {lotInputMode === 'usd' ? (
                    <>
                      <input className="input mono" type="number" placeholder="Min $5" value={amount} onChange={e => setAmount(e.target.value)} min="5" />
                      {derivedLots > 0 && <div style={{ fontSize: '.75rem', color: 'var(--accent)', marginTop: '.25rem' }}>= {derivedLots} lot</div>}
                    </>
                  ) : (
                    <>
                      <input className="input mono" type="number" placeholder="0.01" step="0.01" value={lotSize}
                        onChange={e => setLotSize(e.target.value)} min="0.01" />
                      <div style={{ display: 'flex', gap: '.35rem', marginTop: '.4rem', flexWrap: 'wrap' }}>
                        {LOT_PRESETS.map(l => (
                          <button key={l} type="button" className="chip pct-btn" onClick={() => setLotSize(l.toFixed(2))}>
                            {l}
                          </button>
                        ))}
                      </div>
                      {maxLots > 0 && <div style={{ fontSize: '.72rem', color: 'var(--text3)', marginTop: '.25rem' }}>Max {maxLots.toFixed(2)} lot right now</div>}
                    </>
                  )}
                </>
              ) : (
                <>
                  <div className="input-label">Amount (USDT)</div>
                  <input className="input mono" type="number" placeholder="Min $5" value={amount} onChange={e => setAmount(e.target.value)} min="5" />
                </>
              )}
              {walletConnected && (
                <div style={{ display: 'flex', gap: '.35rem', marginTop: '.4rem', marginBottom: '.75rem' }}>
                  {[25, 50, 75, 100].map(pct => (
                    <button key={pct} type="button" title={`${pct}% of the free margin you can use`} onClick={() => {
                      const budget = (Math.max(0, spendable) * pct) / 100;
                      if (lotEntry) setLotSize(amountToLots(budget).toFixed(2));
                      else setAmount(budget.toFixed(2));
                    }} className="chip pct-btn">
                      {pct === 100 ? 'Max' : `${pct}%`}
                    </button>
                  ))}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.5rem', marginBottom: '.75rem' }}>
                <div>
                  <div className="input-label">Stop Loss <span style={{ color: 'var(--text3)', fontWeight: 400 }}>(opt)</span></div>
                  <input className="input mono" type="number" placeholder="Price" value={stopLoss} onChange={e => setStopLoss(e.target.value)} />
                </div>
                <div>
                  <div className="input-label">Take Profit <span style={{ color: 'var(--text3)', fontWeight: 400 }}>(opt)</span></div>
                  <input className="input mono" type="number" placeholder="Price" value={takeProfit} onChange={e => setTakeProfit(e.target.value)} />
                </div>
              </div>

              {/* Summary */}
              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: '.7rem .85rem', marginBottom: '.75rem', fontSize: '.8rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '.3rem' }}>
                  <span className="muted">Entry price</span>
                  <span className="mono">${fmtPrice(displayPrice, asset?.category)}</span>
                </div>
                {isForexPair && derivedLots > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '.3rem' }}>
                    <span className="muted">Volume</span>
                    <span className="mono">{derivedLots} lot ({(derivedLots * (forexSpec?.contractSize||100000)).toLocaleString()} {asset?.category === 'metals' ? 'oz' : 'units'})</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '.3rem' }}>
                  <span className="muted">Margin</span>
                  <span className="mono">${tradeAmount.toFixed(2)} USDT</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '.3rem' }}>
                  <span className="muted">Spread cost (fees)</span>
                  <span className="mono">${spreadCost.toFixed(2)} <span className="muted">({spreadLabel})</span></span>
                </div>
                {walletConnected && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '.3rem' }}>
                    <span className="muted">Free margin after</span>
                    <span className="mono" style={{ color: spendable - tradeAmount < 0 ? 'var(--danger)' : undefined }}>{pricesComplete ? `$${(spendable - tradeAmount).toFixed(2)}` : '—'}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '.3rem', borderTop: '1px solid var(--border)' }}>
                  {isForexPair && derivedLots > 0 ? (
                    <>
                      <span className="muted">{asset?.category === 'metals' ? 'P&L per $1 move' : 'Pip value'}</span>
                      <span className="mono" style={{ color: 'var(--accent)' }}>
                        {asset?.category === 'metals'
                          ? `$${(derivedLots * (forexSpec?.contractSize||100)).toFixed(2)}`
                          : `$${forexSpec?.pipValue ? (derivedLots * forexSpec.pipValue).toFixed(2) : '~' + (derivedLots * 100000 * (forexSpec?.pipSize||0.0001) / price).toFixed(2)} /pip`
                        }
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="muted">Est. P&L per 1%</span>
                      <span className="mono" style={{ color: 'var(--accent)' }}>+${estimatedPnl1Pct.toFixed(2)}</span>
                    </>
                  )}
                </div>
              </div>

              {error && <div className="alert alert-danger" role="alert" style={{ marginBottom: '.5rem' }}><Icon name="alert" size={16} /><div className="alert-body">{error}</div></div>}

              <button className={`btn ${direction === 'buy' ? 'btn-buy' : 'btn-sell'} btn-full`} onClick={openTrade} disabled={loading || tradingPaused}>
                {loading ? <><span className="spinner" style={{ width: 14, height: 14 }} /> Executing...</> : `Confirm ${direction === 'buy' ? 'Buy' : 'Sell'} ${isForexPair && derivedLots > 0 ? `${derivedLots} lot ` : ''}${selected}`}
              </button>
              <div style={{ textAlign: 'center', fontSize: '.72rem', color: 'var(--text3)', marginTop: '.5rem' }}>
                Spread {spreadGapPct(selected)}% · Stop-out at {stopOutLevel}% margin level · Live prices
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Trade panel modal (binary + pending orders) */}
      {tradePanel && (
        <div className="modal-overlay" onClick={() => setTradePanel(false)}>
          <div className="modal" role="dialog" aria-modal="true" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
            <div className="modal-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="modal-title">
                {tradeMode === 'binary' ? `Binary ${direction === 'buy' ? 'UP' : 'DOWN'} ${selected}` : `${orderType.replace('_', ' ')} ${selected}`}
                {demoMode ? ' (Demo)' : ''}
              </div>
              <button className="icon-btn" onClick={() => setTradePanel(false)}><Icon name="close" size={18} /></button>
            </div>
            <div className="modal-body">
              {tradeMode === 'binary' ? (
                <>
                  <div style={{ marginBottom: '.75rem' }}>
                    <div className="input-label">Duration</div>
                    <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap' }}>
                      {BINARY_DURATIONS.map(d => (
                        <button key={d.seconds} type="button" className={`chip${binaryDuration === d.seconds ? ' chip-active' : ''}`}
                          onClick={() => setBinaryDuration(d.seconds)}>{d.label}</button>
                      ))}
                    </div>
                  </div>
                  <div style={{ marginBottom: '.75rem' }}>
                    <div className="input-label">Investment (USDT)</div>
                    <input className="input mono" type="number" placeholder="Min $1" value={binaryInvestment} onChange={e => setBinaryInvestment(e.target.value)} min="1" />
                    <div style={{ display: 'flex', gap: '.35rem', marginTop: '.4rem' }}>
                      {BINARY_PRESETS.map(amt => (
                        <button key={amt} type="button" className="chip pct-btn" onClick={() => setBinaryInvestment(String(amt))}>${amt}</button>
                      ))}
                    </div>
                  </div>
                  {binaryInvestment && parseFloat(binaryInvestment) > 0 && (
                    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, padding: '.7rem .85rem', marginBottom: '.75rem', fontSize: '.8rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '.3rem' }}>
                        <span className="muted">Strike price</span>
                        <span className="mono">${fmtPrice(price, asset?.category)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '.3rem' }}>
                        <span className="muted">Payout</span>
                        <span className="mono" style={{ color: 'var(--accent)' }}>{binaryPayoutPercent}%</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '.3rem' }}>
                        <span className="muted">If correct</span>
                        <span className="mono" style={{ color: 'var(--accent)' }}>+${(parseFloat(binaryInvestment) * (binaryPayoutPercent / 100)).toFixed(2)} profit (total ${(parseFloat(binaryInvestment) * (1 + binaryPayoutPercent / 100)).toFixed(2)})</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '.3rem', borderTop: '1px solid var(--border)' }}>
                        <span className="muted">If incorrect</span>
                        <span className="mono" style={{ color: 'var(--danger)' }}>-${parseFloat(binaryInvestment).toFixed(2)} (lose stake)</span>
                      </div>
                    </div>
                  )}
                  {error && <div className="alert alert-danger" role="alert" style={{ marginBottom: '.5rem' }}><Icon name="alert" size={16} /><div className="alert-body">{error}</div></div>}
                  <button className={`btn ${direction === 'buy' ? 'btn-buy' : 'btn-sell'} btn-full`} onClick={openTrade} disabled={loading}>
                    {loading ? 'Placing...' : `${direction === 'buy' ? '▲ UP' : '▼ DOWN'} ${selected}`}
                  </button>
                  <div style={{ textAlign: 'center', fontSize: '.72rem', color: 'var(--text3)', marginTop: '.4rem' }}>{binaryPayoutPercent}% payout · Fixed risk</div>
                </>
              ) : (
                <>
                  {/* Pending order form */}
                  <div style={{ marginBottom: '.75rem' }}>
                    <div className="input-label">Trigger Price</div>
                    <input className="input mono" type="number"
                      placeholder={orderType.startsWith('buy') ? `Buy (Ask) now: $${fmtPrice(askPrice, asset?.category)}` : `Sell (Bid) now: $${fmtPrice(bidPrice, asset?.category)}`}
                      value={triggerPrice} onChange={e => setTriggerPrice(e.target.value)} />
                    <div style={{ fontSize: '.72rem', color: 'var(--text3)', marginTop: '.25rem' }}>
                      {orderType === 'buy_stop' && 'Buys when the Buy price (Ask) rises to this level'}
                      {orderType === 'sell_stop' && 'Sells when the Sell price (Bid) falls to this level'}
                      {orderType === 'buy_limit' && 'Buys when the Buy price (Ask) falls to this level or lower'}
                      {orderType === 'sell_limit' && 'Sells when the Sell price (Bid) rises to this level or higher'}
                    </div>
                  </div>

                  <div style={{ marginBottom: '.75rem' }}>
                    {lotEntry ? (
                      <>
                        <div className="input-label">Volume (lots)</div>
                        <input className="input mono" type="number" placeholder="0.01" step="0.01" value={lotSize} onChange={e => setLotSize(e.target.value)} min="0.01" />
                        {tradeAmount > 0 && <div style={{ fontSize: '.75rem', color: 'var(--text3)', marginTop: '.25rem' }}>Margin ${tradeAmount.toFixed(2)} USDT when it fills</div>}
                      </>
                    ) : (
                      <>
                        <div className="input-label">Amount (USDT)</div>
                        <input className="input mono" type="number" placeholder="Min $5" value={amount} onChange={e => setAmount(e.target.value)} min="5" />
                        {isForexPair && derivedLots > 0 && (
                          <div style={{ fontSize: '.75rem', color: 'var(--accent)', marginTop: '.25rem' }}>= {derivedLots} lot</div>
                        )}
                      </>
                    )}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.5rem', marginBottom: '.75rem' }}>
                    <div>
                      <div className="input-label">Stop Loss <span style={{ color: 'var(--text3)', fontWeight: 400 }}>(opt)</span></div>
                      <input className="input mono" type="number" placeholder="Price" value={stopLoss} onChange={e => setStopLoss(e.target.value)} />
                    </div>
                    <div>
                      <div className="input-label">Take Profit <span style={{ color: 'var(--text3)', fontWeight: 400 }}>(opt)</span></div>
                      <input className="input mono" type="number" placeholder="Price" value={takeProfit} onChange={e => setTakeProfit(e.target.value)} />
                    </div>
                  </div>

                  {error && <div className="alert alert-danger" role="alert" style={{ marginBottom: '.5rem' }}><Icon name="alert" size={16} /><div className="alert-body">{error}</div></div>}

                  <button className={`btn ${orderType.startsWith('buy') ? 'btn-buy' : 'btn-sell'} btn-full`} onClick={openPendingOrder} disabled={loading}>
                    {loading ? 'Placing...' : `Place ${orderType.replace('_', ' ').toUpperCase()}`}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Asset selector modal */}
      {assetModalOpen && (
        <div className="modal-overlay" onClick={() => setAssetModalOpen(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="asset-title" style={{ maxWidth: 560 }} onClick={e => e.stopPropagation()}>
            <div className="modal-hd" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '1rem' }}>
              <div>
                <div className="modal-title" id="asset-title">Select asset</div>
                <div className="modal-sub">Crypto, metals, stocks & forex — settled in USDT</div>
              </div>
              <button className="icon-btn" onClick={() => setAssetModalOpen(false)} aria-label="Close"><Icon name="close" size={18} /></button>
            </div>

            <div style={{ padding: '.9rem 1.5rem 0' }}>
              <div className="seg" role="group" aria-label="Asset category">
                {CATEGORIES.map(c => (
                  <button key={c} type="button" className={category === c ? 'active' : ''} aria-pressed={category === c} onClick={() => setCategory(c)}>
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div className="modal-body asset-list" style={{ paddingTop: '.75rem' }}>
              {filtered.length === 0 ? (
                <div className="empty-state">Loading prices...</div>
              ) : filtered.map(([symbol, a]) => (
                <button key={symbol} type="button" className={`asset-row${selected === symbol ? ' selected' : ''}`}
                  onClick={() => { setSelected(symbol); setAssetModalOpen(false); }}>
                  <AssetLogo symbol={symbol} category={a.category} fallbackText={a.icon} size={34} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '.875rem' }}>{a.symbol}</div>
                    <div style={{ fontSize: '.75rem', color: 'var(--text3)' }}>{a.name}</div>
                  </div>
                  <div className="num asset-price" style={{ fontSize: '.85rem', fontWeight: 600 }}>{a.price > 0 ? `$${fmtPrice(a.price, a.category)}` : '—'}</div>
                  <div className="num asset-change" style={{ fontSize: '.8rem', fontWeight: 600, color: a.change24h != null ? (a.change24h >= 0 ? 'var(--accent)' : 'var(--danger)') : 'var(--text3)' }}>
                    {a.change24h != null ? `${a.change24h >= 0 ? '+' : ''}${a.change24h.toFixed(2)}%` : '—'}
                  </div>
                  <div className="num asset-spread" style={{ fontSize: '.75rem', color: 'var(--text3)' }}>{spreadGapPct(symbol)}%</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
