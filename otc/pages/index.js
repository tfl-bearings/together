import Head from 'next/head';
import Link from 'next/link';
import { COPY } from '../lib/siteCopy';
import { useState, useEffect, useCallback } from 'react';
import Icon from '../components/Icon';

const CATS = ['All', 'Crypto', 'Metals', 'Stocks', 'Forex'];
const SHOWCASE = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'GOLD', 'SILVER', 'AAPL', 'TSLA', 'AMZN', 'NVDA', 'EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'USDCHF'];

const STEPS = [
  { num: '01', title: 'Register', desc: 'Create your free account in under a minute. No complex verification needed to get started.', icon: 'shield' },
  { num: '02', title: 'Fund Your Account', desc: 'Deposit USDT via BEP-20 or TRC-20 network. Verified deposits are credited instantly.', icon: 'wallet' },
  { num: '03', title: 'Begin Trading', desc: 'Access all 17+ instruments from a single USDT balance. Trade crypto, metals, stocks and forex.', icon: 'chart' },
];

const INSTRUMENTS = [
  { title: 'Forex', desc: '6 major currency pairs including EUR/USD, GBP/USD, and USD/JPY with tight spreads.', count: '6 Pairs', letter: 'FX' },
  { title: 'Cryptocurrencies', desc: 'Trade BTC, ETH, SOL, BNB and XRP against USDT with instant execution.', count: '5 Assets', letter: '₿' },
  { title: 'Precious Metals', desc: 'Gold and Silver with real-time pricing sourced from global markets.', count: '2 Metals', letter: 'Au' },
  { title: 'US Stocks', desc: 'Apple, Tesla, Amazon and NVIDIA — trade top US equities from your USDT balance.', count: '4 Stocks', letter: 'St' },
];

const FEATURES = [
  { icon: 'bolt', title: 'Instant Execution', desc: 'No slippage, no requotes. Your trades execute at the price you see on screen.' },
  { icon: 'shield', title: 'Secure Platform', desc: 'All balances held in USDT with company-controlled custodial wallets and multi-layer security.' },
  { icon: 'chart', title: 'All Markets, One Place', desc: 'Crypto, gold, silver, stocks and forex — trade them all from a single unified balance.' },
  { icon: 'sliders', title: 'Risk Management', desc: 'Set stop loss and take profit on any position — at entry or any time while it is open.' },
  { icon: 'refresh', title: 'Real-Time Data', desc: 'Live prices from multiple top-tier data providers with updates every 30 seconds.' },
  { icon: 'chat', title: '24/7 Support', desc: 'A dedicated support team is available around the clock to assist you with any questions.' },
];

const PAYMENTS = [
  { icon: 'bolt', title: 'Instant Deposits', desc: 'Fund your account via BEP-20 or TRC-20 network. Verified deposits are credited instantly.' },
  { icon: 'clock', title: 'Quick Withdrawals', desc: 'Withdrawal requests are reviewed and processed within 24 hours for your security.' },
  { icon: 'wallet', title: 'USDT Settlement', desc: 'All trading settled in stable USDT — no exposure to chain volatility or fiat conversion.' },
  { icon: 'shield', title: 'Security First', desc: 'Rate limiting, encrypted sessions and manual withdrawal review protect your funds.' },
];

const REVIEWS = [
  { name: 'Rahul M.', role: 'Day Trader', text: 'The instant execution is exactly what I needed. No slippage on my forex trades and the USDT settlement keeps things simple and predictable.' },
  { name: 'Sarah K.', role: 'Crypto Investor', text: 'I can trade gold and stocks from the same USDT balance as my crypto. The interface is clean, professional and easy to navigate.' },
  { name: 'James L.', role: 'Swing Trader', text: 'Stop loss and take profit work perfectly. I set my levels and the platform handles the rest. Very responsive support team.' },
];

const FAQS = [
  { q: 'What assets can I trade?', a: '17+ instruments across four categories: 5 cryptocurrencies (BTC, ETH, SOL, BNB, XRP), 2 precious metals (Gold, Silver), 4 US stocks (AAPL, TSLA, AMZN, NVDA), and 6 forex pairs (EUR/USD, GBP/USD, USD/JPY, AUD/USD, USD/CAD, USD/CHF).' },
  { q: 'How do deposits work?', a: 'Send USDT to our deposit address via BEP-20 (BSC) or TRC-20 (TRON) network. BEP-20 deposits are auto-verified and credited instantly. TRC-20 deposits go through manual verification, typically within 30 minutes.' },
  { q: 'What are the trading fees?', a: 'We charge a 0.3% spread on all trades. There are no commissions, no account fees, and no hidden charges. Overnight positions may incur a small holding fee.' },
  { q: 'Is my money safe?', a: 'Your USDT is held in company-controlled custodial wallets. All withdrawals are manually reviewed for security. The platform uses rate limiting, session encryption and multi-layer protection to safeguard your funds.' },
];

const FOOTER_COLS = {
  Explore: [
    { href: '/trade', label: 'Trade' },
    { href: '/dashboard', label: 'Dashboard' },
    { href: '/wallet', label: 'Wallet' },
    { href: '/algobot', label: 'AlgoBot' },
    { href: '/referrals', label: 'Referrals' },
  ],
  Resources: [
    { href: '/support', label: 'Support' },
    { href: '/risk-disclaimer', label: 'Risk Disclaimer' },
    { href: '/terms', label: 'Terms of Service' },
    { href: '/privacy', label: 'Privacy Policy' },
    { href: '/refund-policy', label: 'Refund Policy' },
  ],
};

function fmtPrice(p, cat) {
  if (!p || p <= 0) return null;
  if (cat === 'forex') return p > 100 ? p.toFixed(2) : p.toFixed(4);
  if (cat === 'metals') return p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return p < 1 ? p.toFixed(4) : p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function AssetIcon({ symbol, icon, category, size = 36 }) {
  if (category === 'metals') {
    return (
      <span className="lp-mkt-icon lp-mkt-icon-metals" style={{ width: size, height: size }}>
        <svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24" fill="none">
          <rect x="2" y="7" width="20" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.6"/>
          <rect x="5" y="9.5" width="14" height="7" rx="1" stroke="currentColor" strokeWidth="1.3" opacity="0.6"/>
        </svg>
      </span>
    );
  }
  return (
    <span className="lp-mkt-icon" style={{ width: size, height: size, fontSize: icon?.length > 2 ? size * 0.28 : icon?.length > 1 ? size * 0.34 : size * 0.48 }}>
      {icon || symbol?.slice(0, 2)}
    </span>
  );
}

function Stars() {
  return (
    <span className="lp-stars">
      {[...Array(5)].map((_, i) => (
        <svg key={i} width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="none">
          <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
        </svg>
      ))}
    </span>
  );
}

function HeroChart() {
  return (
    <svg viewBox="0 0 900 280" preserveAspectRatio="none" className="lp-chart-svg">
      <defs>
        <linearGradient id="cf" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.18" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="cl" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.08" />
          <stop offset="40%" stopColor="var(--accent)" stopOpacity="0.5" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="1" />
        </linearGradient>
        <filter id="glow"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      {[70, 120, 170, 220].map(y => (
        <line key={y} x1="0" y1={y} x2="900" y2={y} stroke="var(--border)" strokeWidth="0.5" opacity="0.5" strokeDasharray="6,6" />
      ))}
      {[180, 360, 540, 720].map(x => (
        <line key={x} x1={x} y1="20" x2={x} y2="270" stroke="var(--border)" strokeWidth="0.5" opacity="0.3" />
      ))}
      <path d="M0,240 L45,235 L90,228 L135,232 L180,218 L225,222 L270,205 L315,210 L360,192 L405,198 L450,175 L495,180 L540,158 L585,165 L630,140 L675,148 L720,118 L765,125 L810,95 L855,80 L900,55 L900,280 L0,280 Z" fill="url(#cf)" />
      <path d="M0,240 L45,235 L90,228 L135,232 L180,218 L225,222 L270,205 L315,210 L360,192 L405,198 L450,175 L495,180 L540,158 L585,165 L630,140 L675,148 L720,118 L765,125 L810,95 L855,80 L900,55" fill="none" stroke="url(#cl)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx="900" cy="55" r="5" fill="var(--accent)" filter="url(#glow)" />
      <circle cx="900" cy="55" r="14" fill="var(--accent)" opacity="0.08">
        <animate attributeName="r" values="10;18;10" dur="2.5s" repeatCount="indefinite" />
        <animate attributeName="opacity" values="0.12;0.03;0.12" dur="2.5s" repeatCount="indefinite" />
      </circle>
    </svg>
  );
}

export default function Landing() {
  const [prices, setPrices] = useState({});
  const [theme, setTheme] = useState('dark');
  const [cat, setCat] = useState('All');
  const [updatedAt, setUpdatedAt] = useState(null);
  const [openFaq, setOpenFaq] = useState(null);

  const fetchPrices = useCallback(() => {
    fetch('/api/prices')
      .then(r => r.json())
      .then(d => {
        if (d.assets) setPrices(d.assets);
        if (d.updatedAt) setUpdatedAt(d.updatedAt);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchPrices();
    const iv = setInterval(fetchPrices, 30000);
    return () => clearInterval(iv);
  }, [fetchPrices]);

  useEffect(() => {
    setTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
  }, []);

  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (_) {}
    setTheme(next);
  };

  const filtered = SHOWCASE.filter(sym => {
    if (cat === 'All') return true;
    return prices[sym]?.category === cat.toLowerCase();
  });

  const timeAgo = updatedAt ? (() => {
    const sec = Math.floor((Date.now() - new Date(updatedAt).getTime()) / 1000);
    if (sec < 5) return 'just now';
    if (sec < 60) return `${sec}s ago`;
    return `${Math.floor(sec / 60)}m ago`;
  })() : null;

  return (
    <>
      <Head>
        <title>Bitget FX Markets — Trade Crypto, Metals, Stocks & Forex with USDT</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="description" content="Trade 17+ instruments across crypto, precious metals, US stocks, and forex from a single USDT balance. Instant execution, no slippage." />
      </Head>

      <style>{`
        .lp { --gold: #E8B73E; --blue: #4D8EFF; }

        /* ========== NAV ========== */
        .lp-nav { position: fixed; top: 0; left: 0; right: 0; height: 64px; z-index: 100; display: flex; align-items: center; justify-content: space-between; padding: 0 2rem;
          background: color-mix(in srgb, var(--bg) 82%, transparent); backdrop-filter: saturate(160%) blur(20px); -webkit-backdrop-filter: saturate(160%) blur(20px); border-bottom: 1px solid var(--border); }
        .lp-nav-center { display: flex; align-items: center; gap: 2rem; }
        .lp-nav-link { font-size: .875rem; font-weight: 500; color: var(--text2); transition: color .15s; }
        .lp-nav-link:hover { color: var(--text); }
        .lp-nav-right { display: flex; align-items: center; gap: .6rem; }

        /* ========== HERO ========== */
        .lp-hero { position: relative; overflow: hidden; padding: 9rem 2rem 0; text-align: center; }
        .lp-hero-bg { position: absolute; inset: 0; pointer-events: none; z-index: 0; }
        .lp-hero-glow { position: absolute; top: -200px; left: 50%; transform: translateX(-50%); width: 1000px; max-width: 180vw; height: 750px;
          background: radial-gradient(ellipse at 50% 30%, color-mix(in srgb, var(--accent) 14%, transparent) 0%, color-mix(in srgb, var(--blue) 6%, transparent) 40%, transparent 70%); filter: blur(80px); }
        .lp-hero-glow2 { position: absolute; top: 80px; right: 5%; width: 500px; height: 500px;
          background: radial-gradient(circle, color-mix(in srgb, var(--blue) 10%, transparent), transparent 70%); filter: blur(60px); }
        .lp-hero-glow3 { position: absolute; top: 200px; left: 5%; width: 400px; height: 400px;
          background: radial-gradient(circle, color-mix(in srgb, var(--accent) 6%, transparent), transparent 70%); filter: blur(50px); }
        .lp-hero-mesh { position: absolute; inset: 0; opacity: 0.035;
          background-image: linear-gradient(var(--text) 1px, transparent 1px), linear-gradient(90deg, var(--text) 1px, transparent 1px);
          background-size: 60px 60px; mask-image: radial-gradient(ellipse 80% 60% at 50% 30%, black 20%, transparent 70%); -webkit-mask-image: radial-gradient(ellipse 80% 60% at 50% 30%, black 20%, transparent 70%); }
        .lp-hero-inner { position: relative; z-index: 1; max-width: 850px; margin: 0 auto; }
        .lp-badge { display: inline-flex; align-items: center; gap: .5rem; padding: .45rem 1.1rem; border-radius: 999px; font-size: .72rem; font-weight: 600; letter-spacing: .08em; text-transform: uppercase;
          background: var(--accent-bg); border: 1px solid color-mix(in srgb, var(--accent) 20%, transparent); color: var(--accent); margin-bottom: 2.5rem; }
        .lp-h1 { font-size: clamp(2.8rem, 7vw, 4.5rem); font-weight: 800; letter-spacing: -.05em; line-height: 1.05; margin-bottom: 1.75rem; }
        .lp-cyan { color: var(--accent); }
        .lp-grad { background: linear-gradient(135deg, var(--accent), var(--blue)); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; }
        .lp-hero-sub { font-size: clamp(1rem, 2.2vw, 1.2rem); color: var(--text2); line-height: 1.7; max-width: 560px; margin: 0 auto 2.5rem; }
        .lp-hero-ctas { display: flex; gap: .75rem; justify-content: center; flex-wrap: wrap; }

        /* ========== HERO CHART ========== */
        .lp-chart-section { position: relative; z-index: 1; max-width: 1000px; margin: 4rem auto 0; }
        .lp-chart-frame { position: relative; border-radius: 20px; overflow: hidden; border: 1px solid color-mix(in srgb, var(--accent) 15%, var(--border));
          background: linear-gradient(180deg, color-mix(in srgb, var(--surface2) 80%, transparent), color-mix(in srgb, var(--bg) 90%, transparent));
          box-shadow: 0 20px 60px -20px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.04); }
        .lp-chart-bar { display: flex; align-items: center; justify-content: space-between; padding: .65rem 1.25rem; border-bottom: 1px solid var(--border); }
        .lp-chart-bar-left { display: flex; align-items: center; gap: .75rem; }
        .lp-chart-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 8px var(--accent); }
        .lp-chart-asset { font-weight: 700; font-size: .9rem; }
        .lp-chart-price { font-family: var(--font-mono); font-weight: 700; font-size: .9rem; color: var(--accent); }
        .lp-chart-change { font-size: .75rem; font-weight: 600; padding: .15rem .5rem; border-radius: 6px; }
        .lp-chart-change.up { color: var(--accent); background: var(--accent-bg); }
        .lp-chart-change.down { color: var(--danger); background: var(--danger-bg); }
        .lp-chart-svg { display: block; width: 100%; height: auto; }
        .lp-chart-tooltip { position: absolute; right: 2rem; top: 50%; transform: translateY(-50%); padding: .65rem 1rem; border-radius: 12px;
          background: color-mix(in srgb, var(--surface2) 90%, transparent); border: 1px solid color-mix(in srgb, var(--accent) 25%, var(--border));
          backdrop-filter: blur(12px); box-shadow: 0 8px 24px -8px rgba(0,0,0,0.5); }
        .lp-chart-tooltip-date { font-size: .65rem; color: var(--text3); margin-bottom: .15rem; }
        .lp-chart-tooltip-price { font-family: var(--font-mono); font-weight: 700; font-size: 1rem; color: var(--text); }

        /* ========== HERO STATS ========== */
        .lp-hero-stats { display: flex; justify-content: center; gap: 3.5rem; flex-wrap: wrap; max-width: 800px; margin: 3.5rem auto 0; padding: 2.5rem 0; border-top: 1px solid var(--border); }
        .lp-hero-stat { text-align: center; }
        .lp-hero-stat-val { font-size: 2rem; font-weight: 800; letter-spacing: -.03em; color: var(--accent); }
        .lp-hero-stat-label { font-size: .8rem; color: var(--text3); margin-top: .25rem; }

        /* ========== SECTIONS ========== */
        .lp-section { max-width: 1200px; margin: 0 auto; padding: 5rem 2rem; }
        .lp-section-alt { background: var(--surface); border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); }
        .lp-section-head { text-align: center; margin-bottom: 3rem; }
        .lp-tag { display: inline-flex; align-items: center; gap: .4rem; font-size: .72rem; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--accent); margin-bottom: .75rem; }
        .lp-section-title { font-size: clamp(1.6rem, 3.5vw, 2.25rem); font-weight: 700; letter-spacing: -.035em; line-height: 1.15; margin-bottom: .75rem; }
        .lp-section-desc { font-size: 1rem; color: var(--text2); max-width: 560px; margin: 0 auto; line-height: 1.6; }

        /* ========== STEPS ========== */
        .lp-steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1.5rem; }
        .lp-step { position: relative; padding: 2rem 1.5rem; border-radius: 20px; background: var(--surface2); border: 1px solid var(--border);
          transition: border-color .25s, transform .25s, box-shadow .25s; }
        .lp-step:hover { border-color: color-mix(in srgb, var(--accent) 35%, var(--border)); transform: translateY(-4px);
          box-shadow: 0 16px 48px -16px color-mix(in srgb, var(--accent) 15%, transparent); }
        .lp-step-num { display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; border-radius: 14px; font-size: 1.1rem; font-weight: 800; letter-spacing: -.02em; margin-bottom: 1.25rem;
          background: linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 50%, var(--blue))); color: var(--on-accent); }
        .lp-step h3 { font-size: 1.1rem; font-weight: 700; margin-bottom: .5rem; letter-spacing: -.02em; }
        .lp-step p { font-size: .875rem; color: var(--text2); line-height: 1.65; }
        .lp-step-arrow { display: none; position: absolute; right: -1.5rem; top: 50%; transform: translateY(-50%); color: var(--text3); z-index: 2; }

        /* ========== MARKETS ========== */
        .lp-mkt-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: 1.5rem; flex-wrap: wrap; }
        .lp-mkt-fresh { display: flex; align-items: center; gap: .35rem; font-size: .75rem; color: var(--text3); }
        .lp-mkt-fresh .live-dot { width: 6px; height: 6px; }
        .lp-cats { display: flex; gap: .35rem; overflow-x: auto; scrollbar-width: none; padding-bottom: 2px; }
        .lp-cats::-webkit-scrollbar { display: none; }
        .lp-cat { height: 34px; padding: 0 .85rem; border-radius: 10px; border: 1px solid var(--border); background: transparent; color: var(--text3); font: 500 .8rem var(--font-sans); cursor: pointer; transition: all .15s; white-space: nowrap; }
        .lp-cat:hover { color: var(--text); border-color: var(--border-strong); }
        .lp-cat.active { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }

        .lp-mkt-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap: .75rem; margin-top: 1rem; }
        .lp-mkt-card { display: flex; flex-direction: column; padding: 1rem; border-radius: 16px; background: var(--surface2); border: 1px solid var(--border); cursor: pointer;
          transition: border-color .25s, box-shadow .25s, transform .25s; text-decoration: none; color: inherit; }
        .lp-mkt-card:hover { border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
          box-shadow: 0 8px 32px -12px color-mix(in srgb, var(--accent) 12%, transparent); transform: translateY(-2px); }
        .lp-mkt-card-top { display: flex; align-items: center; gap: .6rem; margin-bottom: .7rem; }
        .lp-mkt-icon { border-radius: 50%; display: flex; align-items: center; justify-content: center; flex-shrink: 0; background: var(--accent-bg); color: var(--accent); font-weight: 700; letter-spacing: -.02em; }
        .lp-mkt-icon-metals { color: var(--accent); }
        .lp-mkt-sym { font-weight: 700; font-size: .875rem; }
        .lp-mkt-name { font-size: .72rem; color: var(--text3); margin-top: 1px; }
        .lp-mkt-price { font-family: var(--font-mono); font-variant-numeric: tabular-nums; font-weight: 700; font-size: 1.05rem; letter-spacing: -.02em; margin-bottom: .3rem; }
        .lp-mkt-change { display: inline-flex; align-items: center; gap: .2rem; font-size: .75rem; font-weight: 600; font-family: var(--font-mono); padding: .15rem .5rem; border-radius: 6px; }
        .lp-mkt-change.up { color: var(--accent); background: var(--accent-bg); }
        .lp-mkt-change.down { color: var(--danger); background: var(--danger-bg); }
        .lp-mkt-loading { color: var(--text3); font-size: .78rem; padding: .3rem 0; }
        .lp-mkt-unavail { color: var(--text3); font-size: .78rem; font-style: italic; }

        /* ========== INSTRUMENTS ========== */
        .lp-inst-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1.25rem; }
        .lp-inst { padding: 1.75rem 1.5rem; border-radius: 20px; background: var(--surface2); border: 1px solid var(--border);
          transition: border-color .25s, transform .25s, box-shadow .25s; }
        .lp-inst:hover { border-color: color-mix(in srgb, var(--accent) 30%, var(--border)); transform: translateY(-3px);
          box-shadow: 0 16px 48px -16px color-mix(in srgb, var(--accent) 12%, transparent); }
        .lp-inst-icon { width: 52px; height: 52px; border-radius: 16px; display: flex; align-items: center; justify-content: center; font-size: 1.25rem; font-weight: 800; margin-bottom: 1.25rem;
          background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 15%, transparent), color-mix(in srgb, var(--blue) 10%, transparent)); color: var(--accent); border: 1px solid color-mix(in srgb, var(--accent) 18%, transparent); }
        .lp-inst h3 { font-size: 1.1rem; font-weight: 700; margin-bottom: .4rem; letter-spacing: -.02em; }
        .lp-inst p { font-size: .84rem; color: var(--text2); line-height: 1.6; margin-bottom: 1rem; }
        .lp-inst-count { display: inline-flex; align-items: center; gap: .3rem; font-size: .75rem; font-weight: 600; color: var(--accent); padding: .3rem .7rem; border-radius: 8px; background: var(--accent-bg); }

        /* ========== FEATURES ========== */
        .lp-feat-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1.25rem; }
        .lp-feat { display: flex; gap: 1rem; padding: 1.5rem; border-radius: 18px; background: var(--surface2); border: 1px solid var(--border);
          transition: border-color .25s, transform .25s; }
        .lp-feat:hover { border-color: color-mix(in srgb, var(--accent) 25%, var(--border)); transform: translateY(-2px); }
        .lp-feat-icon { width: 44px; height: 44px; border-radius: 13px; display: grid; place-items: center; flex-shrink: 0; background: var(--accent-bg); color: var(--accent); }
        .lp-feat h3 { font-size: .95rem; font-weight: 700; margin-bottom: .35rem; letter-spacing: -.01em; }
        .lp-feat p { font-size: .84rem; color: var(--text2); line-height: 1.6; margin: 0; }

        /* ========== PAYMENTS ========== */
        .lp-pay-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1.25rem; }
        .lp-pay { text-align: center; padding: 2rem 1.25rem; border-radius: 20px; background: var(--surface2); border: 1px solid var(--border);
          transition: border-color .25s, transform .25s; }
        .lp-pay:hover { border-color: color-mix(in srgb, var(--accent) 25%, var(--border)); transform: translateY(-2px); }
        .lp-pay-icon { width: 52px; height: 52px; border-radius: 16px; display: grid; place-items: center; margin: 0 auto 1.25rem;
          background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 12%, transparent), color-mix(in srgb, var(--blue) 8%, transparent)); color: var(--accent); border: 1px solid color-mix(in srgb, var(--accent) 14%, transparent); }
        .lp-pay h3 { font-size: 1rem; font-weight: 700; margin-bottom: .4rem; }
        .lp-pay p { font-size: .84rem; color: var(--text2); line-height: 1.6; }

        /* ========== REVIEWS ========== */
        .lp-rev-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1.25rem; }
        .lp-rev { padding: 1.75rem 1.5rem; border-radius: 20px; background: var(--surface2); border: 1px solid var(--border); }
        .lp-stars { display: inline-flex; gap: 2px; color: var(--gold); margin-bottom: .85rem; }
        .lp-rev-text { font-size: .9rem; color: var(--text2); line-height: 1.7; margin-bottom: 1.25rem; font-style: italic; }
        .lp-rev-author { display: flex; align-items: center; gap: .65rem; }
        .lp-rev-avatar { width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; font-size: .8rem; font-weight: 700;
          background: linear-gradient(135deg, var(--accent), var(--blue)); color: var(--on-accent); }
        .lp-rev-name { font-size: .875rem; font-weight: 600; }
        .lp-rev-role { font-size: .75rem; color: var(--text3); }

        /* ========== FAQ ========== */
        .lp-faq-list { max-width: 720px; margin: 0 auto; display: flex; flex-direction: column; gap: .5rem; }
        .lp-faq-item { border-radius: 16px; background: var(--surface2); border: 1px solid var(--border); overflow: hidden; transition: border-color .2s; }
        .lp-faq-item.open { border-color: color-mix(in srgb, var(--accent) 30%, var(--border)); }
        .lp-faq-q { display: flex; align-items: center; justify-content: space-between; gap: 1rem; width: 100%; padding: 1.15rem 1.5rem; background: none; border: none; color: var(--text); font: 600 .95rem/1.4 var(--font-sans); cursor: pointer; text-align: left; }
        .lp-faq-q:hover { color: var(--accent); }
        .lp-faq-chevron { flex-shrink: 0; color: var(--text3); transition: transform .25s var(--ease), color .15s; }
        .lp-faq-item.open .lp-faq-chevron { transform: rotate(180deg); color: var(--accent); }
        .lp-faq-a { padding: 0 1.5rem 1.25rem; font-size: .875rem; color: var(--text2); line-height: 1.7; }

        /* ========== STATS BANNER ========== */
        .lp-stats-section { position: relative; overflow: hidden; }
        .lp-stats-section::before { content: ''; position: absolute; inset: 0; opacity: .5;
          background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 6%, transparent), color-mix(in srgb, var(--blue) 4%, transparent)); }
        .lp-stats-row { position: relative; display: flex; justify-content: center; gap: 4rem; flex-wrap: wrap; max-width: 1000px; margin: 0 auto; padding: 3.5rem 2rem; }
        .lp-stat { text-align: center; }
        .lp-stat-val { font-size: 2.25rem; font-weight: 800; letter-spacing: -.03em; color: var(--accent); }
        .lp-stat-label { font-size: .85rem; color: var(--text2); margin-top: .2rem; }

        /* ========== CTA ========== */
        .lp-cta { position: relative; overflow: hidden; text-align: center; padding: 5rem 2rem; }
        .lp-cta::before { content: ''; position: absolute; inset: 0;
          background: radial-gradient(ellipse at 50% 50%, color-mix(in srgb, var(--accent) 8%, transparent), transparent 70%); }
        .lp-cta-inner { position: relative; z-index: 1; }
        .lp-cta h2 { font-size: clamp(1.6rem, 4vw, 2.5rem); font-weight: 800; letter-spacing: -.04em; margin-bottom: .75rem; }
        .lp-cta p { color: var(--text2); font-size: 1.05rem; margin-bottom: 2rem; }

        /* ========== FOOTER ========== */
        .lp-footer { border-top: 1px solid var(--border); background: var(--surface); }
        .lp-footer-inner { max-width: 1200px; margin: 0 auto; padding: 3.5rem 2rem 2rem; }
        .lp-footer-top { display: grid; grid-template-columns: 1.5fr 1fr 1fr; gap: 3rem; margin-bottom: 2.5rem; }
        .lp-footer-brand { max-width: 320px; }
        .lp-footer-brand p { font-size: .84rem; color: var(--text3); line-height: 1.65; margin-top: .85rem; }
        .lp-footer-col h4 { font-size: .8rem; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--text2); margin-bottom: .85rem; }
        .lp-footer-col a { display: block; font-size: .875rem; color: var(--text3); padding: .25rem 0; transition: color .15s; }
        .lp-footer-col a:hover { color: var(--accent); }
        .lp-footer-disc { padding: 1.5rem 0; border-top: 1px solid var(--border); }
        .lp-footer-disc p { font-size: .72rem; color: var(--text3); line-height: 1.7; max-width: 800px; }
        .lp-footer-bottom { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .75rem; padding-top: 1.25rem; border-top: 1px solid var(--border); font-size: .78rem; color: var(--text3); }
        .lp-footer-links { display: flex; gap: 1.25rem; flex-wrap: wrap; }
        .lp-footer-links a { color: var(--text3); transition: color .15s; }
        .lp-footer-links a:hover { color: var(--text); }

        /* ========== RESPONSIVE ========== */
        @media (min-width: 769px) { .lp-step-arrow { display: block; } }
        @media (max-width: 1024px) {
          .lp-inst-grid { grid-template-columns: repeat(2, 1fr); }
          .lp-pay-grid { grid-template-columns: repeat(2, 1fr); }
        }
        @media (max-width: 768px) {
          .lp-nav { padding: 0 1rem; height: 56px; }
          .lp-nav-center { display: none; }
          .lp-hero { padding: 7rem 1rem 0; }
          .lp-section { padding: 3.5rem 1rem; }
          .lp-steps { grid-template-columns: 1fr; gap: 1rem; }
          .lp-step-arrow { display: none !important; }
          .lp-mkt-grid { grid-template-columns: repeat(2, 1fr); gap: .5rem; }
          .lp-mkt-card { padding: .85rem; }
          .lp-mkt-price { font-size: .95rem; }
          .lp-inst-grid { grid-template-columns: 1fr; }
          .lp-feat-grid { grid-template-columns: 1fr; }
          .lp-pay-grid { grid-template-columns: 1fr; gap: 1rem; }
          .lp-rev-grid { grid-template-columns: 1fr; }
          .lp-hero-stats { gap: 1.5rem; padding-top: 2rem; }
          .lp-stats-row { gap: 2rem; }
          .lp-footer-top { grid-template-columns: 1fr; gap: 2rem; }
          .lp-footer-brand { max-width: 100%; }
          .lp-hero-ctas .btn { width: 100%; }
          .lp-mkt-head { flex-direction: column; align-items: flex-start; gap: .75rem; }
          .lp-chart-section { margin-top: 2.5rem; }
          .lp-chart-tooltip { display: none; }
        }
        @media (max-width: 400px) {
          .lp-mkt-grid { grid-template-columns: repeat(2, 1fr); gap: .4rem; }
          .lp-mkt-card { padding: .75rem .7rem; }
          .lp-mkt-icon { width: 30px !important; height: 30px !important; }
          .lp-mkt-sym { font-size: .78rem; }
          .lp-mkt-price { font-size: .88rem; }
        }
      `}</style>

      <div className="lp">
        {/* ===== NAV ===== */}
        <nav className="lp-nav">
          <Link href="/" className="nav-logo" aria-label="Bitget FX Markets home">
            <span className="logo-mark"><Icon name="logo" size={16} strokeWidth={2.4} /></span>
            <span>Bitget FX <span className="brand-accent">Markets</span></span>
          </Link>
          <div className="lp-nav-center">
            <Link href="/trade" className="lp-nav-link">Markets</Link>
            <Link href="/wallet" className="lp-nav-link">Deposit</Link>
            <Link href="/support" className="lp-nav-link">Support</Link>
          </div>
          <div className="lp-nav-right">
            <button className="theme-toggle" onClick={toggleTheme} aria-label={theme === 'light' ? 'Switch to dark' : 'Switch to light'} title="Toggle theme">
              <Icon name={theme === 'light' ? 'moon' : 'sun'} size={17} />
            </button>
            <Link href="/trade" className="btn btn-secondary btn-sm">Log In</Link>
            <Link href="/trade" className="btn btn-primary btn-sm">Open Account</Link>
          </div>
        </nav>

        {/* ===== HERO ===== */}
        <section className="lp-hero">
          <div className="lp-hero-bg">
            <div className="lp-hero-glow" />
            <div className="lp-hero-glow2" />
            <div className="lp-hero-glow3" />
            <div className="lp-hero-mesh" />
          </div>

          <div className="lp-hero-inner">
            <div className="lp-badge"><Icon name="bolt" size={13} /> {COPY.homeBadge}</div>
            <h1 className="lp-h1">Trade With <span className="lp-cyan">Trust</span>,<br />Grow With <span className="lp-grad">Confidence</span></h1>
            <p className="lp-hero-sub">Access 17+ global instruments — crypto, precious metals, US stocks, and forex — all from a single USDT balance with instant execution and no slippage.</p>
            <div className="lp-hero-ctas">
              <Link href="/trade" className="btn btn-primary" style={{ fontSize: '.95rem', padding: '.85rem 2rem' }}>Open Account <Icon name="arrow" size={16} /></Link>
              <Link href="/trade" className="btn btn-secondary" style={{ fontSize: '.95rem', padding: '.85rem 2rem' }}>Start Trading</Link>
            </div>
          </div>

          {/* Chart visualization */}
          <div className="lp-chart-section">
            <div className="lp-chart-frame">
              <div className="lp-chart-bar">
                <div className="lp-chart-bar-left">
                  <span className="lp-chart-dot" />
                  <span className="lp-chart-asset">
                    {prices.BTC ? 'BTC / USDT' : 'Live Market'}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '.6rem' }}>
                  {prices.BTC && (
                    <>
                      <span className="lp-chart-price">${fmtPrice(prices.BTC.price, 'crypto')}</span>
                      {prices.BTC.change24h != null && (
                        <span className={`lp-chart-change ${prices.BTC.change24h >= 0 ? 'up' : 'down'}`}>
                          {prices.BTC.change24h >= 0 ? '+' : ''}{prices.BTC.change24h.toFixed(2)}%
                        </span>
                      )}
                    </>
                  )}
                </div>
              </div>
              <HeroChart />
              {prices.GOLD && (
                <div className="lp-chart-tooltip">
                  <div className="lp-chart-tooltip-date">GOLD / USDT</div>
                  <div className="lp-chart-tooltip-price">${fmtPrice(prices.GOLD.price, 'metals')}</div>
                </div>
              )}
            </div>
          </div>

          {/* Stats */}
          <div className="lp-hero-stats">
            <div className="lp-hero-stat"><div className="lp-hero-stat-val">17+</div><div className="lp-hero-stat-label">Trading Instruments</div></div>
            <div className="lp-hero-stat"><div className="lp-hero-stat-val">0.3%</div><div className="lp-hero-stat-label">Tight Spreads</div></div>
            <div className="lp-hero-stat"><div className="lp-hero-stat-val">24/7</div><div className="lp-hero-stat-label">Trading Access</div></div>
            <div className="lp-hero-stat"><div className="lp-hero-stat-val">USDT</div><div className="lp-hero-stat-label">Stable Settlement</div></div>
          </div>
        </section>

        {/* ===== STEPS ===== */}
        <section className="lp-section-alt">
          <div className="lp-section">
            <div className="lp-section-head">
              <div className="lp-tag"><Icon name="bolt" size={13} /> Getting Started</div>
              <h2 className="lp-section-title">Start Trading in 3 Simple Steps</h2>
              <p className="lp-section-desc">Get from zero to your first trade in minutes — no complex verification needed to begin.</p>
            </div>
            <div className="lp-steps">
              {STEPS.map((s, i) => (
                <div key={s.title} className="lp-step">
                  <div className="lp-step-num">{s.num}</div>
                  <h3>{s.title}</h3>
                  <p>{s.desc}</p>
                  {i < STEPS.length - 1 && (
                    <span className="lp-step-arrow">
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ===== LIVE PRICES ===== */}
        <div className="lp-section">
          <div className="lp-section-head">
            <div className="lp-tag"><Icon name="chart" size={13} /> Live Prices</div>
            <h2 className="lp-section-title">Live Market Prices</h2>
            <p className="lp-section-desc">Real-time prices across all asset classes, updated every 30 seconds.</p>
          </div>
          <div className="lp-mkt-head">
            <div className="lp-cats" role="group" aria-label="Market category">
              {CATS.map(c => (
                <button key={c} type="button" className={`lp-cat${cat === c ? ' active' : ''}`} onClick={() => setCat(c)}>{c}</button>
              ))}
            </div>
            <div className="lp-mkt-meta">
              {timeAgo && <div className="lp-mkt-fresh"><span className="live-dot" /> Updated {timeAgo}</div>}
            </div>
          </div>
          <div className="lp-mkt-grid">
            {filtered.map(sym => {
              const a = prices[sym];
              const priceFmt = a ? fmtPrice(a.price, a.category) : null;
              const up = (a?.change24h || 0) >= 0;
              return (
                <Link key={sym} href={`/trade?asset=${sym}`} className="lp-mkt-card">
                  <div className="lp-mkt-card-top">
                    <AssetIcon symbol={sym} icon={a?.icon} category={a?.category} size={36} />
                    <div>
                      <div className="lp-mkt-sym">{a?.symbol || sym}</div>
                      <div className="lp-mkt-name">{a?.name || sym}</div>
                    </div>
                  </div>
                  {a && priceFmt ? (
                    <>
                      <div className="lp-mkt-price" style={a.stale ? { opacity: 0.55 } : undefined}>
                        ${priceFmt}
                        {a.stale && <span style={{ fontSize: '.6rem', marginLeft: '.3rem', color: 'var(--warning)' }} title="Price may be delayed">stale</span>}
                      </div>
                      <div>
                        {a.change24h != null ? (
                          <span className={`lp-mkt-change ${up ? 'up' : 'down'}`}>{up ? '+' : ''}{a.change24h.toFixed(2)}%</span>
                        ) : (
                          <span className="lp-mkt-change" style={{ color: 'var(--text3)', background: 'var(--surface)' }}>—</span>
                        )}
                      </div>
                    </>
                  ) : a && !priceFmt ? (
                    <div className="lp-mkt-unavail">Price unavailable</div>
                  ) : (
                    <div className="lp-mkt-loading">Loading…</div>
                  )}
                </Link>
              );
            })}
          </div>
        </div>

        {/* ===== INSTRUMENTS ===== */}
        <section className="lp-section-alt">
          <div className="lp-section">
            <div className="lp-section-head">
              <div className="lp-tag"><Icon name="sliders" size={13} /> Instruments</div>
              <h2 className="lp-section-title">Diverse Trading Instruments</h2>
              <p className="lp-section-desc">Four asset classes, one USDT balance. Trade what the market gives you.</p>
            </div>
            <div className="lp-inst-grid">
              {INSTRUMENTS.map(inst => (
                <div key={inst.title} className="lp-inst">
                  <div className="lp-inst-icon">{inst.letter}</div>
                  <h3>{inst.title}</h3>
                  <p>{inst.desc}</p>
                  <span className="lp-inst-count">{inst.count}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ===== FEATURES ===== */}
        <div className="lp-section">
          <div className="lp-section-head">
            <div className="lp-tag"><Icon name="shield" size={13} /> Platform</div>
            <h2 className="lp-section-title">Why Bitget FX Markets</h2>
            <p className="lp-section-desc">Everything you need to trade with confidence, in one place.</p>
          </div>
          <div className="lp-feat-grid">
            {FEATURES.map(f => (
              <div key={f.title} className="lp-feat">
                <div className="lp-feat-icon"><Icon name={f.icon} size={20} /></div>
                <div>
                  <h3>{f.title}</h3>
                  <p>{f.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ===== PAYMENTS ===== */}
        <section className="lp-section-alt">
          <div className="lp-section">
            <div className="lp-section-head">
              <div className="lp-tag"><Icon name="wallet" size={13} /> Payments</div>
              <h2 className="lp-section-title">Seamless Deposits & Withdrawals</h2>
              <p className="lp-section-desc">Fund and withdraw with ease. Your money, always accessible.</p>
            </div>
            <div className="lp-pay-grid">
              {PAYMENTS.map(p => (
                <div key={p.title} className="lp-pay">
                  <div className="lp-pay-icon"><Icon name={p.icon} size={22} /></div>
                  <h3>{p.title}</h3>
                  <p>{p.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ===== REVIEWS ===== */}
        <div className="lp-section">
          <div className="lp-section-head">
            <div className="lp-tag"><Stars /> Trusted by Traders</div>
            <h2 className="lp-section-title">What Our Traders Say</h2>
            <p className="lp-section-desc">Real feedback from real traders using our platform every day.</p>
          </div>
          <div className="lp-rev-grid">
            {REVIEWS.map(r => (
              <div key={r.name} className="lp-rev">
                <Stars />
                <p className="lp-rev-text">&ldquo;{r.text}&rdquo;</p>
                <div className="lp-rev-author">
                  <div className="lp-rev-avatar">{r.name.charAt(0)}</div>
                  <div>
                    <div className="lp-rev-name">{r.name}</div>
                    <div className="lp-rev-role">{r.role}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ===== FAQ ===== */}
        <section className="lp-section-alt">
          <div className="lp-section">
            <div className="lp-section-head">
              <div className="lp-tag"><Icon name="chat" size={13} /> FAQ</div>
              <h2 className="lp-section-title">Frequently Asked Questions</h2>
              <p className="lp-section-desc">Find answers to common questions about trading on our platform.</p>
            </div>
            <div className="lp-faq-list">
              {FAQS.map((f, i) => (
                <div key={i} className={`lp-faq-item${openFaq === i ? ' open' : ''}`}>
                  <button className="lp-faq-q" onClick={() => setOpenFaq(openFaq === i ? null : i)}>
                    {f.q}
                    <Icon name="chevron" size={18} className="lp-faq-chevron" />
                  </button>
                  {openFaq === i && <div className="lp-faq-a">{f.a}</div>}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ===== STATS ===== */}
        <section className="lp-section-alt lp-stats-section">
          <div className="lp-stats-row">
            <div className="lp-stat"><div className="lp-stat-val">5+</div><div className="lp-stat-label">Years Experience</div></div>
            <div className="lp-stat"><div className="lp-stat-val">10K+</div><div className="lp-stat-label">Active Traders</div></div>
            <div className="lp-stat"><div className="lp-stat-val">17+</div><div className="lp-stat-label">Instruments</div></div>
            <div className="lp-stat"><div className="lp-stat-val">100%</div><div className="lp-stat-label">Secure Platform</div></div>
          </div>
        </section>

        {/* ===== CTA ===== */}
        <section className="lp-cta">
          <div className="lp-cta-inner">
            <h2>Ready to Start Trading?</h2>
            <p>Join thousands of traders and access global markets with USDT.</p>
            <Link href="/trade" className="btn btn-primary" style={{ fontSize: '1rem', padding: '1rem 2.5rem' }}>Start Trading Now <Icon name="arrow" size={16} /></Link>
          </div>
        </section>

        {/* ===== FOOTER ===== */}
        <footer className="lp-footer">
          <div className="lp-footer-inner">
            <div className="lp-footer-top">
              <div className="lp-footer-brand">
                <Link href="/" className="nav-logo" style={{ fontSize: '1rem' }}>
                  <span className="logo-mark"><Icon name="logo" size={16} strokeWidth={2.4} /></span>
                  <span>Bitget FX <span className="brand-accent">Markets</span></span>
                </Link>
                <p>Trade crypto, precious metals, US stocks and forex — all from a single USDT balance with instant execution and no slippage.</p>
              </div>
              {Object.entries(FOOTER_COLS).map(([title, links]) => (
                <div key={title} className="lp-footer-col">
                  <h4>{title}</h4>
                  {links.map(l => <Link key={l.href} href={l.href}>{l.label}</Link>)}
                </div>
              ))}
            </div>
            <div className="lp-footer-disc">
              <p><strong style={{ color: 'var(--text2)' }}>Risk Disclaimer:</strong> Trading financial instruments involves significant risk and may not be suitable for all investors. Past performance is not indicative of future results. You should carefully consider your investment objectives, level of experience, and risk appetite before trading. Only invest money you can afford to lose.</p>
            </div>
            <div className="lp-footer-bottom">
              <div>&copy; {new Date().getFullYear()} Bitget FX Markets. All rights reserved.</div>
              <div className="lp-footer-links">
                <Link href="/terms">Terms</Link>
                <Link href="/privacy">Privacy</Link>
                <Link href="/risk-disclaimer">Risk Disclaimer</Link>
                <Link href="/refund-policy">Refund Policy</Link>
                <Link href="/support">Support</Link>
              </div>
            </div>
          </div>
        </footer>
      </div>
    </>
  );
}
