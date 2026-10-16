import Head from 'next/head';
import Link from 'next/link';
import { COPY } from '../lib/siteCopy';
import { useState, useEffect } from 'react';
import Icon from '../components/Icon';

const FEATURES = [
  { icon: 'shield', title: 'Secure & stable', desc: 'All balances held in USDT. No exposure to the price swings of the chain underneath.' },
  { icon: 'sliders', title: 'Stop loss & take profit', desc: 'Set your exit levels on any position — at entry, or any time after.' },
  { icon: 'chart', title: 'All markets, one place', desc: 'Crypto, gold, silver, stocks and forex — trade them all from a single balance.' },
  { icon: 'refresh', title: 'Real-time prices', desc: 'Live prices from top data providers, updated every 30 seconds.' },
  { icon: 'wallet', title: 'Custodial wallet security', desc: 'Deposits are held in a company-controlled wallet and tracked as your USDT balance. Withdrawals are reviewed before release.' },
  { icon: 'chat', title: '24/7 support', desc: 'A dedicated support team, available around the clock, right inside the app.' },
];

const FOOTER_LINKS = [
  { href: '/terms', label: 'Terms' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/risk-disclaimer', label: 'Risk Disclaimer' },
  { href: '/refund-policy', label: 'Refund Policy' },
  { href: '/support', label: 'Support' },
];

function fmtPrice(p, cat) {
  if (cat === 'forex') return p > 100 ? p.toFixed(2) : p.toFixed(4);
  return p < 1 ? p.toFixed(4) : p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function Landing() {
  const [prices, setPrices] = useState({});
  const [theme, setTheme] = useState('dark');

  useEffect(() => {
    fetch('/api/prices').then(r => r.json()).then(d => setPrices(d.assets || {})).catch(() => {});
  }, []);

  useEffect(() => {
    setTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
  }, []);

  const toggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (_) {}
    setTheme(next);
  };

  const featured = ['BTC', 'ETH', 'SOL', 'GOLD', 'AAPL', 'EURUSD'];

  return (
    <>
      <Head>
        <title>Bitget FX Markets — Trade Crypto, Metals, Stocks & Forex with USDT</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </Head>

      <style>{`
        .lp-nav { position: fixed; top: 0; left: 0; right: 0; height: 60px; z-index: 100; display: flex; align-items: center; justify-content: space-between; padding: 0 1.5rem;
          background: color-mix(in srgb, var(--bg) 78%, transparent); backdrop-filter: saturate(160%) blur(16px); -webkit-backdrop-filter: saturate(160%) blur(16px); border-bottom: 1px solid var(--border); }
        .lp-nav-actions { display: flex; align-items: center; gap: .6rem; }
        .lp-main { padding-top: 60px; }
        .lp-section { max-width: 1120px; margin: 0 auto; padding: 0 1.5rem; }
        .lp-hero { position: relative; overflow: hidden; text-align: center; padding: 5.5rem 1.5rem 4rem; }
        .lp-hero-glow { position: absolute; top: -10%; left: 50%; transform: translateX(-50%); width: 760px; max-width: 120vw; height: 620px; pointer-events: none; z-index: 0;
          background: radial-gradient(circle at 50% 35%, color-mix(in srgb, var(--accent) 16%, transparent), transparent 60%); filter: blur(10px); }
        .lp-hero-inner { position: relative; z-index: 1; max-width: 780px; margin: 0 auto; }
        .lp-badge { display: inline-flex; align-items: center; gap: .4rem; padding: .35rem .85rem; border-radius: 999px; font-size: .75rem; font-weight: 600; letter-spacing: .02em;
          background: var(--accent-bg); border: 1px solid color-mix(in srgb, var(--accent) 25%, transparent); color: var(--accent); margin-bottom: 1.5rem; }
        .lp-h1 { font-size: clamp(2.4rem, 6vw, 3.9rem); font-weight: 600; letter-spacing: -.035em; line-height: 1.05; margin-bottom: 1.25rem; }
        .lp-grad { background: linear-gradient(120deg, var(--accent), var(--info)); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; }
        .lp-sub { font-size: clamp(1rem, 2.2vw, 1.15rem); color: var(--text2); line-height: 1.6; max-width: 560px; margin: 0 auto 2rem; }
        .lp-cta-row { display: flex; gap: .75rem; justify-content: center; flex-wrap: wrap; }
        .lp-trust { display: flex; gap: 1.25rem; justify-content: center; flex-wrap: wrap; margin-top: 2rem; color: var(--text3); font-size: .8125rem; }
        .lp-trust span { display: inline-flex; align-items: center; gap: .4rem; }
        .lp-trust svg { color: var(--accent); }
        .lp-heading { text-align: center; margin-bottom: 2.5rem; }
        .lp-heading h2 { font-size: clamp(1.5rem, 3.5vw, 1.9rem); font-weight: 600; letter-spacing: -.03em; }
        .lp-heading p { color: var(--text2); font-size: .9375rem; margin-top: .4rem; }
        .lp-price-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(165px, 1fr)); gap: .75rem; }
        .lp-price { display: flex; flex-direction: column; align-items: center; gap: .3rem; text-align: center; padding: 1.1rem 1rem; }
        .lp-coin { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; background: var(--accent-bg); color: var(--accent); font-weight: 700; font-size: .95rem; margin-bottom: .25rem; }
        .lp-feat-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 1rem; }
        .lp-feat { display: flex; flex-direction: column; gap: .75rem; }
        .lp-band { border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); background: var(--surface); }
        .lp-cta { text-align: center; padding: 5rem 1.5rem; }
        .lp-cta h2 { font-size: clamp(1.7rem, 4vw, 2.1rem); font-weight: 600; letter-spacing: -.03em; margin-bottom: .75rem; }
        .lp-cta p { color: var(--text2); margin-bottom: 1.75rem; }
        .lp-foot { border-top: 1px solid var(--border); }
        .lp-foot-inner { max-width: 1120px; margin: 0 auto; padding: 1.5rem; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .9rem; font-size: .8125rem; color: var(--text3); }
        .lp-foot-links { display: flex; gap: 1.25rem; flex-wrap: wrap; }
        .lp-foot-links a:hover { color: var(--text); }
        .lp-section-pad { padding: 4rem 0; }
        @media (max-width: 600px) {
          .lp-nav { padding: 0 1rem; }
          .lp-nav .lp-hide-sm { display: none; }
          .lp-hero { padding: 4rem 1.25rem 3rem; }
          .lp-section-pad { padding: 3rem 0; }
          .lp-cta-row .btn { width: 100%; }
        }
      `}</style>

      {/* Nav */}
      <nav className="lp-nav">
        <Link href="/" className="nav-logo" aria-label="Bitget FX Markets home">
          <span className="logo-mark"><Icon name="logo" size={16} strokeWidth={2.4} /></span>
          <span>Bitget FX <span className="brand-accent">Markets</span></span>
        </Link>
        <div className="lp-nav-actions">
          <button className="theme-toggle" onClick={toggleTheme} aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'} title="Toggle theme">
            <Icon name={theme === 'light' ? 'moon' : 'sun'} size={17} />
          </button>
          <Link href="/dashboard" className="btn btn-secondary btn-sm lp-hide-sm">Dashboard</Link>
          <Link href="/trade" className="btn btn-primary btn-sm">Start Trading</Link>
        </div>
      </nav>

      <main className="lp-main">
        {/* Hero */}
        <section className="lp-hero">
          <div className="lp-hero-glow" />
          <div className="lp-hero-inner">
            <div className="lp-badge"><Icon name="bolt" size={13} /> {COPY.homeBadge}</div>
            <h1 className="lp-h1">Trade Crypto, Metals,<br />Stocks & Forex with <span className="lp-grad">USDT</span></h1>
            <p className="lp-sub">{COPY.homeHero}</p>
            <div className="lp-cta-row">
              <Link href="/trade" className="btn btn-primary" style={{ fontSize: '.9375rem', padding: '.8rem 1.75rem' }}>Start Trading <Icon name="arrow" size={16} /></Link>
              <Link href="/wallet" className="btn btn-secondary" style={{ fontSize: '.9375rem', padding: '.8rem 1.75rem' }}>Deposit USDT</Link>
            </div>
            <div className="lp-trust">
              <span><Icon name="bolt" size={14} /> Instant execution</span>
              <span><Icon name="shield" size={14} /> USDT settlement</span>
              <span><Icon name="chart" size={14} /> Crypto · Metals · Stocks · Forex</span>
            </div>
          </div>
        </section>

        {/* Live prices */}
        <section className="lp-section lp-section-pad">
          <div className="lp-heading">
            <h2>Live market prices</h2>
            <p>Real prices, updated every 30 seconds</p>
          </div>
          <div className="lp-price-grid">
            {featured.map(sym => {
              const a = prices[sym];
              const up = (a?.change24h || 0) >= 0;
              return (
                <div key={sym} className="card lp-price">
                  <div className="lp-coin">{a?.icon || sym.slice(0, 2)}</div>
                  <div style={{ fontWeight: 600, fontSize: '.875rem' }}>{a?.symbol || sym}</div>
                  {a ? (
                    <>
                      <div className="num" style={{ fontWeight: 600, fontSize: '1rem' }}>${fmtPrice(a.price, a.category)}</div>
                      <span className={`badge ${up ? 'badge-green' : 'badge-red'}`}>{up ? '+' : ''}{(a.change24h || 0).toFixed(2)}%</span>
                    </>
                  ) : (
                    <div style={{ color: 'var(--text3)', fontSize: '.78rem' }}>Loading…</div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Features */}
        <section className="lp-band">
          <div className="lp-section lp-section-pad">
            <div className="lp-heading">
              <h2>Why Bitget FX Markets</h2>
              <p>Everything you need to trade with confidence</p>
            </div>
            <div className="lp-feat-grid">
              {FEATURES.map(f => (
                <div key={f.title} className="card lp-feat">
                  <div className="icon-tile"><Icon name={f.icon} size={20} /></div>
                  <div style={{ fontWeight: 600, fontSize: '.95rem' }}>{f.title}</div>
                  <div style={{ fontSize: '.8125rem', color: 'var(--text2)', lineHeight: 1.6 }}>{f.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Custody & Execution transparency */}
        <section className="lp-section lp-section-pad" style={{ maxWidth: 820 }}>
          <div className="lp-heading">
            <h2>How custody &amp; execution work</h2>
            <p>Plain-language summary — full terms in our Risk Disclaimer</p>
          </div>
          <div className="card" style={{ lineHeight: 1.7, fontSize: '.9rem', color: 'var(--text2)' }}>
            <p style={{ marginBottom: '1rem' }}><strong style={{ color: 'var(--text)' }}>This is a custodial platform.</strong> When you deposit USDT, it is sent to a wallet controlled by Bitget FX Markets, not an address you individually control. Your dashboard balance is a ledger entry we maintain, not an on-chain balance you can move without going through us.</p>
            <p style={{ marginBottom: '1rem' }}><strong style={{ color: 'var(--text)' }}>{COPY.homeExecTitle}</strong> {COPY.homeExecBody}</p>
            <p style={{ margin: 0 }}><strong style={{ color: 'var(--text)' }}>Withdrawals are manually reviewed</strong> before funds are released back to your wallet, typically within 24 hours. This is a fraud-prevention control, and it means withdrawals are not instant or fully automated.</p>
          </div>
        </section>

        {/* CTA */}
        <section className="lp-band">
          <div className="lp-cta">
            <h2>Ready to start trading?</h2>
            <p>Sign up and deposit USDT to begin.</p>
            <Link href="/trade" className="btn btn-primary" style={{ fontSize: '.9375rem', padding: '.85rem 2rem' }}>Open your first trade <Icon name="arrow" size={16} /></Link>
          </div>
        </section>

        {/* Footer */}
        <footer className="lp-foot">
          <div className="lp-foot-inner">
            <div>© {new Date().getFullYear()} Bitget FX Markets. All rights reserved.</div>
            <div className="lp-foot-links">
              {FOOTER_LINKS.map(l => <Link key={l.href} href={l.href}>{l.label}</Link>)}
            </div>
          </div>
        </footer>
      </main>
    </>
  );
}
