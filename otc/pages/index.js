import Head from 'next/head';
import Link from 'next/link';
import { COPY } from '../lib/siteCopy';
import { useState, useEffect, useCallback } from 'react';
import Icon from '../components/Icon';

const FEATURES = [
  { icon: 'shield', title: 'Secure & stable', desc: 'All balances held in USDT. No exposure to chain volatility.' },
  { icon: 'sliders', title: 'Stop loss & take profit', desc: 'Set your exit levels on any position — at entry, or any time after.' },
  { icon: 'chart', title: 'All markets, one place', desc: 'Crypto, gold, silver, stocks and forex — trade them all from a single balance.' },
  { icon: 'refresh', title: 'Real-time prices', desc: 'Live prices from top data providers. Updates every 30 seconds.' },
  { icon: 'wallet', title: 'Custodial wallet', desc: 'Deposits held in a company-controlled wallet, tracked as your USDT balance.' },
  { icon: 'chat', title: '24/7 support', desc: 'A dedicated support team, available around the clock.' },
];

const FOOTER_LINKS = [
  { href: '/terms', label: 'Terms' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/risk-disclaimer', label: 'Risk Disclaimer' },
  { href: '/refund-policy', label: 'Refund Policy' },
  { href: '/support', label: 'Support' },
];

const CATS = ['All', 'Crypto', 'Metals', 'Stocks', 'Forex'];

const SHOWCASE = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'GOLD', 'SILVER', 'AAPL', 'TSLA', 'AMZN', 'NVDA', 'EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'USDCHF'];

function fmtPrice(p, cat) {
  if (!p || p <= 0) return null;
  if (cat === 'forex') return p > 100 ? p.toFixed(2) : p.toFixed(4);
  if (cat === 'metals') return p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return p < 1 ? p.toFixed(4) : p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function AssetIcon({ symbol, icon, category, size = 36 }) {
  if (category === 'metals') {
    return (
      <span className="hp-icon hp-icon-metals" style={{ width: size, height: size }}>
        <svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24" fill="none">
          <rect x="2" y="7" width="20" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.6"/>
          <rect x="5" y="9.5" width="14" height="7" rx="1" stroke="currentColor" strokeWidth="1.3" opacity="0.6"/>
        </svg>
      </span>
    );
  }
  return (
    <span className="hp-icon" style={{ width: size, height: size, fontSize: icon?.length > 2 ? size * 0.28 : icon?.length > 1 ? size * 0.34 : size * 0.48 }}>
      {icon || symbol?.slice(0, 2)}
    </span>
  );
}

export default function Landing() {
  const [prices, setPrices] = useState({});
  const [theme, setTheme] = useState('dark');
  const [cat, setCat] = useState('All');
  const [updatedAt, setUpdatedAt] = useState(null);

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
      </Head>

      <style>{`
        .hp-nav { position: fixed; top: 0; left: 0; right: 0; height: 60px; z-index: 100; display: flex; align-items: center; justify-content: space-between; padding: 0 1.5rem;
          background: color-mix(in srgb, var(--bg) 85%, transparent); backdrop-filter: saturate(160%) blur(16px); -webkit-backdrop-filter: saturate(160%) blur(16px); border-bottom: 1px solid var(--border); }
        .hp-nav-actions { display: flex; align-items: center; gap: .5rem; }
        .hp-main { padding-top: 60px; }
        .hp-section { max-width: 1200px; margin: 0 auto; padding: 0 1.5rem; }

        /* Hero */
        .hp-hero { position: relative; overflow: hidden; text-align: center; padding: 4.5rem 1.5rem 3.5rem; }
        .hp-hero-glow { position: absolute; top: -20%; left: 50%; transform: translateX(-50%); width: 800px; max-width: 140vw; height: 600px; pointer-events: none; z-index: 0;
          background: radial-gradient(circle at 50% 40%, color-mix(in srgb, var(--accent) 14%, transparent), transparent 55%); filter: blur(40px); }
        .hp-hero-inner { position: relative; z-index: 1; max-width: 720px; margin: 0 auto; }
        .hp-badge { display: inline-flex; align-items: center; gap: .4rem; padding: .3rem .8rem; border-radius: 999px; font-size: .72rem; font-weight: 600; letter-spacing: .03em;
          background: var(--accent-bg); border: 1px solid color-mix(in srgb, var(--accent) 22%, transparent); color: var(--accent); margin-bottom: 1.25rem; }
        .hp-h1 { font-size: clamp(2.2rem, 5.5vw, 3.5rem); font-weight: 700; letter-spacing: -.04em; line-height: 1.08; margin-bottom: 1rem; }
        .hp-grad { background: linear-gradient(120deg, var(--accent), #3B82F6); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; }
        .hp-sub { font-size: clamp(.95rem, 2vw, 1.1rem); color: var(--text2); line-height: 1.65; max-width: 520px; margin: 0 auto 1.75rem; }
        .hp-ctas { display: flex; gap: .65rem; justify-content: center; flex-wrap: wrap; }
        .hp-trust { display: flex; gap: 1rem; justify-content: center; flex-wrap: wrap; margin-top: 1.75rem; color: var(--text3); font-size: .78rem; }
        .hp-trust span { display: inline-flex; align-items: center; gap: .35rem; }
        .hp-trust svg { color: var(--accent); }

        /* Market section */
        .hp-market-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: 1.5rem; flex-wrap: wrap; }
        .hp-market-head h2 { font-size: clamp(1.3rem, 3vw, 1.7rem); font-weight: 700; letter-spacing: -.03em; margin: 0; }
        .hp-market-meta { display: flex; align-items: center; gap: .75rem; }
        .hp-freshness { display: flex; align-items: center; gap: .35rem; font-size: .75rem; color: var(--text3); }
        .hp-freshness .live-dot { width: 6px; height: 6px; }
        .hp-cats { display: flex; gap: .3rem; overflow-x: auto; scrollbar-width: none; padding-bottom: 2px; }
        .hp-cats::-webkit-scrollbar { display: none; }
        .hp-cat { height: 32px; padding: 0 .75rem; border-radius: 8px; border: 1px solid var(--border); background: transparent; color: var(--text3); font: 500 .78rem var(--font-sans); cursor: pointer; transition: all .15s; white-space: nowrap; }
        .hp-cat:hover { color: var(--text); border-color: var(--border-strong); }
        .hp-cat.active { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }

        /* Market cards grid */
        .hp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: .65rem; }
        .hp-card { display: flex; flex-direction: column; padding: 1rem; border-radius: 14px; background: var(--surface2); border: 1px solid var(--border); cursor: pointer; transition: border-color .18s, box-shadow .18s, transform .18s; text-decoration: none; color: inherit; }
        .hp-card:hover { border-color: color-mix(in srgb, var(--accent) 40%, var(--border)); box-shadow: 0 4px 20px -8px rgba(0,212,170,0.12); transform: translateY(-1px); }
        .hp-card-top { display: flex; align-items: center; gap: .55rem; margin-bottom: .65rem; }
        .hp-icon { border-radius: 50%; display: flex; align-items: center; justify-content: center; flex-shrink: 0; background: var(--accent-bg); color: var(--accent); font-weight: 700; letter-spacing: -.02em; }
        .hp-icon-metals { color: var(--accent); }
        .hp-card-sym { font-weight: 700; font-size: .85rem; }
        .hp-card-name { font-size: .7rem; color: var(--text3); margin-top: 1px; }
        .hp-card-price { font-family: var(--font-mono); font-variant-numeric: tabular-nums; font-weight: 700; font-size: 1.05rem; letter-spacing: -.02em; margin-bottom: .25rem; }
        .hp-card-change { display: inline-flex; align-items: center; gap: .2rem; font-size: .75rem; font-weight: 600; font-family: var(--font-mono); padding: .15rem .5rem; border-radius: 6px; }
        .hp-card-change.up { color: var(--accent); background: var(--accent-bg); }
        .hp-card-change.down { color: var(--danger); background: var(--danger-bg); }
        .hp-card-loading { color: var(--text3); font-size: .78rem; padding: .3rem 0; }
        .hp-card-unavailable { color: var(--text3); font-size: .78rem; font-style: italic; }

        /* Features */
        .hp-feat-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: .75rem; }
        .hp-feat { display: flex; gap: .85rem; padding: 1.25rem; border-radius: 14px; background: var(--surface2); border: 1px solid var(--border); }
        .hp-feat-text h3 { font-size: .9rem; font-weight: 600; margin: 0 0 .3rem; }
        .hp-feat-text p { font-size: .8125rem; color: var(--text2); line-height: 1.6; margin: 0; }

        /* Band / CTA / Footer */
        .hp-band { border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); background: var(--surface); }
        .hp-pad { padding: 3.5rem 0; }
        .hp-heading { text-align: center; margin-bottom: 2rem; }
        .hp-heading h2 { font-size: clamp(1.4rem, 3vw, 1.8rem); font-weight: 700; letter-spacing: -.03em; }
        .hp-heading p { color: var(--text2); font-size: .9rem; margin-top: .3rem; }
        .hp-cta { text-align: center; padding: 4rem 1.5rem; }
        .hp-cta h2 { font-size: clamp(1.5rem, 3.5vw, 2rem); font-weight: 700; letter-spacing: -.03em; margin-bottom: .6rem; }
        .hp-cta p { color: var(--text2); margin-bottom: 1.5rem; font-size: .95rem; }
        .hp-foot { border-top: 1px solid var(--border); }
        .hp-foot-inner { max-width: 1200px; margin: 0 auto; padding: 1.25rem 1.5rem; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .75rem; font-size: .78rem; color: var(--text3); }
        .hp-foot-links { display: flex; gap: 1rem; flex-wrap: wrap; }
        .hp-foot-links a { color: var(--text3); }
        .hp-foot-links a:hover { color: var(--text); }

        /* Custody block */
        .hp-custody { max-width: 780px; margin: 0 auto; }
        .hp-custody .card { line-height: 1.7; font-size: .875rem; color: var(--text2); }

        /* Stats row */
        .hp-stats { display: flex; justify-content: center; gap: 2.5rem; flex-wrap: wrap; padding: 2rem 0 0; }
        .hp-stat { text-align: center; }
        .hp-stat-val { font-size: 1.5rem; font-weight: 700; letter-spacing: -.02em; color: var(--accent); }
        .hp-stat-label { font-size: .75rem; color: var(--text3); margin-top: .15rem; }

        @media (max-width: 768px) {
          .hp-nav { padding: 0 1rem; height: 56px; }
          .hp-hero { padding: 3rem 1rem 2.5rem; }
          .hp-section { padding: 0 1rem; }
          .hp-grid { grid-template-columns: repeat(2, 1fr); gap: .5rem; }
          .hp-card { padding: .85rem; }
          .hp-card-price { font-size: .95rem; }
          .hp-feat-grid { grid-template-columns: 1fr; }
          .hp-pad { padding: 2.5rem 0; }
          .hp-ctas .btn { width: 100%; }
          .hp-stats { gap: 1.5rem; }
          .hp-market-head { flex-direction: column; align-items: flex-start; gap: .75rem; }
        }
        @media (max-width: 400px) {
          .hp-grid { grid-template-columns: repeat(2, 1fr); gap: .4rem; }
          .hp-card { padding: .75rem .7rem; }
          .hp-icon { width: 30px !important; height: 30px !important; }
          .hp-card-sym { font-size: .78rem; }
          .hp-card-price { font-size: .88rem; }
        }
      `}</style>

      {/* Nav */}
      <nav className="hp-nav">
        <Link href="/" className="nav-logo" aria-label="Bitget FX Markets home">
          <span className="logo-mark"><Icon name="logo" size={16} strokeWidth={2.4} /></span>
          <span>Bitget FX <span className="brand-accent">Markets</span></span>
        </Link>
        <div className="hp-nav-actions">
          <button className="theme-toggle" onClick={toggleTheme} aria-label={theme === 'light' ? 'Switch to dark' : 'Switch to light'} title="Toggle theme">
            <Icon name={theme === 'light' ? 'moon' : 'sun'} size={17} />
          </button>
          <Link href="/trade" className="btn btn-primary btn-sm">Start Trading</Link>
        </div>
      </nav>

      <main className="hp-main">
        {/* Hero */}
        <section className="hp-hero">
          <div className="hp-hero-glow" />
          <div className="hp-hero-inner">
            <div className="hp-badge"><Icon name="bolt" size={12} /> {COPY.homeBadge}</div>
            <h1 className="hp-h1">Trade Crypto, Metals,<br />Stocks & Forex with <span className="hp-grad">USDT</span></h1>
            <p className="hp-sub">{COPY.homeHero}</p>
            <div className="hp-ctas">
              <Link href="/trade" className="btn btn-primary" style={{ fontSize: '.9rem', padding: '.75rem 1.5rem' }}>Start Trading <Icon name="arrow" size={15} /></Link>
              <Link href="/wallet" className="btn btn-secondary" style={{ fontSize: '.9rem', padding: '.75rem 1.5rem' }}>Deposit USDT</Link>
            </div>
            <div className="hp-stats">
              <div className="hp-stat"><div className="hp-stat-val">17+</div><div className="hp-stat-label">Instruments</div></div>
              <div className="hp-stat"><div className="hp-stat-val">0.3%</div><div className="hp-stat-label">Spread</div></div>
              <div className="hp-stat"><div className="hp-stat-val">24/7</div><div className="hp-stat-label">Trading</div></div>
              <div className="hp-stat"><div className="hp-stat-val">USDT</div><div className="hp-stat-label">Settlement</div></div>
            </div>
          </div>
        </section>

        {/* Live market prices */}
        <section className="hp-section hp-pad">
          <div className="hp-market-head">
            <div>
              <h2>Live Markets</h2>
            </div>
            <div className="hp-market-meta">
              {timeAgo && (
                <div className="hp-freshness">
                  <span className="live-dot" /> Updated {timeAgo}
                </div>
              )}
            </div>
          </div>

          <div className="hp-cats" role="group" aria-label="Market category">
            {CATS.map(c => (
              <button key={c} type="button" className={`hp-cat${cat === c ? ' active' : ''}`} onClick={() => setCat(c)}>{c}</button>
            ))}
          </div>

          <div className="hp-grid" style={{ marginTop: '1rem' }}>
            {filtered.map(sym => {
              const a = prices[sym];
              const priceFmt = a ? fmtPrice(a.price, a.category) : null;
              const up = (a?.change24h || 0) >= 0;
              return (
                <Link key={sym} href={`/trade?asset=${sym}`} className="hp-card">
                  <div className="hp-card-top">
                    <AssetIcon symbol={sym} icon={a?.icon} category={a?.category} size={36} />
                    <div>
                      <div className="hp-card-sym">{a?.symbol || sym}</div>
                      <div className="hp-card-name">{a?.name || sym}</div>
                    </div>
                  </div>
                  {a && priceFmt ? (
                    <>
                      <div className="hp-card-price" style={a.stale ? { opacity: 0.55 } : undefined}>
                        ${priceFmt}
                        {a.stale && <span style={{ fontSize: '.6rem', marginLeft: '.3rem', color: 'var(--warning)' }} title="Price may be delayed">stale</span>}
                      </div>
                      <div>
                        {a.change24h != null ? (
                          <span className={`hp-card-change ${up ? 'up' : 'down'}`}>
                            {up ? '+' : ''}{a.change24h.toFixed(2)}%
                          </span>
                        ) : (
                          <span className="hp-card-change" style={{ color: 'var(--text3)', background: 'var(--surface)' }}>—</span>
                        )}
                      </div>
                    </>
                  ) : a && !priceFmt ? (
                    <div className="hp-card-unavailable">Price unavailable</div>
                  ) : (
                    <div className="hp-card-loading">Loading…</div>
                  )}
                </Link>
              );
            })}
          </div>
        </section>

        {/* Trust indicators */}
        <div style={{ textAlign: 'center', padding: '0 1rem 2rem' }}>
          <div className="hp-trust">
            <span><Icon name="bolt" size={14} /> Instant execution</span>
            <span><Icon name="shield" size={14} /> USDT settlement</span>
            <span><Icon name="chart" size={14} /> Crypto · Metals · Stocks · Forex</span>
          </div>
        </div>

        {/* Features */}
        <section className="hp-band">
          <div className="hp-section hp-pad">
            <div className="hp-heading">
              <h2>Why Bitget FX Markets</h2>
              <p>Everything you need to trade with confidence</p>
            </div>
            <div className="hp-feat-grid">
              {FEATURES.map(f => (
                <div key={f.title} className="hp-feat">
                  <div className="icon-tile" style={{ flexShrink: 0 }}><Icon name={f.icon} size={18} /></div>
                  <div className="hp-feat-text">
                    <h3>{f.title}</h3>
                    <p>{f.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Custody & Execution */}
        <section className="hp-section hp-pad hp-custody">
          <div className="hp-heading">
            <h2>How custody &amp; execution work</h2>
            <p>Plain-language summary — full terms in our Risk Disclaimer</p>
          </div>
          <div className="card" style={{ lineHeight: 1.7, fontSize: '.875rem', color: 'var(--text2)' }}>
            <p style={{ marginBottom: '.85rem' }}><strong style={{ color: 'var(--text)' }}>This is a custodial platform.</strong> When you deposit USDT, it is sent to a wallet controlled by Bitget FX Markets, not an address you individually control. Your dashboard balance is a ledger entry we maintain.</p>
            <p style={{ marginBottom: '.85rem' }}><strong style={{ color: 'var(--text)' }}>{COPY.homeExecTitle}</strong> {COPY.homeExecBody}</p>
            <p style={{ margin: 0 }}><strong style={{ color: 'var(--text)' }}>Withdrawals are manually reviewed</strong> before funds are released, typically within 24 hours.</p>
          </div>
        </section>

        {/* CTA */}
        <section className="hp-band">
          <div className="hp-cta">
            <h2>Ready to start trading?</h2>
            <p>Sign up and deposit USDT to begin.</p>
            <Link href="/trade" className="btn btn-primary" style={{ fontSize: '.9rem', padding: '.8rem 1.75rem' }}>Open your first trade <Icon name="arrow" size={15} /></Link>
          </div>
        </section>

        {/* Footer */}
        <footer className="hp-foot">
          <div className="hp-foot-inner">
            <div>&copy; {new Date().getFullYear()} Bitget FX Markets. All rights reserved.</div>
            <div className="hp-foot-links">
              {FOOTER_LINKS.map(l => <Link key={l.href} href={l.href}>{l.label}</Link>)}
            </div>
          </div>
        </footer>
      </main>
    </>
  );
}
