import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import Icon from './Icon';

export const MARKET_LINKS = [
  { href: '/markets#forex', label: 'Forex', desc: 'EUR/USD, GBP/USD, USD/JPY and more' },
  { href: '/markets#metals', label: 'Metals', desc: 'Gold and silver, traded in lots' },
  { href: '/markets#crypto', label: 'Crypto', desc: 'BTC, ETH, SOL, BNB and XRP' },
  { href: '/markets#stocks', label: 'US Stocks', desc: 'Apple, Tesla, Amazon and NVIDIA' },
];

export const PLATFORM_LINKS = [
  { href: '/platform#web-trader', label: 'Web Trader', desc: 'Trade in your browser, nothing to install' },
  { href: '/platform#account', label: 'Account & Margin', desc: 'Equity, free margin and stop-out' },
  { href: '/platform#demo', label: 'Demo Account', desc: 'Practise with virtual funds' },
];

export const RESOURCE_LINKS = [
  { href: '/resources#basics', label: 'Trading Basics', desc: 'Lots, pips, bid, ask and spread' },
  { href: '/resources#risk', label: 'Margin & Risk', desc: 'Margin level and stop-out explained' },
  { href: '/resources#orders', label: 'Order Types', desc: 'Market, limit and stop orders' },
  { href: '/resources#glossary', label: 'Glossary', desc: 'Trading terms in plain words' },
];

const NAV = [
  { href: '/', label: 'Home' },
  { href: '/about', label: 'About Us' },
  { href: '/markets', label: 'Market', children: MARKET_LINKS },
  { href: '/platform', label: 'Platform', children: PLATFORM_LINKS },
  { href: '/resources', label: 'Resources', children: RESOURCE_LINKS },
  { href: '/faq', label: 'FAQ' },
  { href: '/contact', label: 'Contact Us' },
];

// Log In / Open Account open the sign-in dialog in _app when it hands us the
// handlers; anywhere else they fall back to the trade page, which offers it too.
function AuthAction({ onClick, className, children }) {
  if (onClick) return <button type="button" className={className} onClick={onClick}>{children}</button>;
  return <Link href="/trade" className={className}>{children}</Link>;
}

export default function SiteHeader({ theme, onToggleTheme, walletConnected, onLogin, onSignup }) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [localTheme, setLocalTheme] = useState(null);

  useEffect(() => { setMenuOpen(false); }, [router.asPath]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = e => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [menuOpen]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!onToggleTheme) setLocalTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
  }, [onToggleTheme]);

  const currentTheme = theme || localTheme || 'dark';
  const toggleTheme = (e) => {
    if (onToggleTheme) { onToggleTheme(e); return; }
    const next = currentTheme === 'light' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (_) {}
    setLocalTheme(next);
  };

  const isActive = href => router.pathname === href;
  const closeMenu = () => setMenuOpen(false);
  // A dropdown stays open while it holds focus; drop focus once a link is chosen.
  const pick = e => e.currentTarget.blur();

  const account = walletConnected ? (
    <>
      <Link href="/dashboard" className="btn btn-secondary btn-sm">Dashboard</Link>
      <Link href="/trade" className="btn btn-primary btn-sm">Trade Now</Link>
    </>
  ) : (
    <>
      <AuthAction onClick={onLogin} className="btn btn-secondary btn-sm">Log In</AuthAction>
      <AuthAction onClick={onSignup} className="btn btn-primary btn-sm">Open Account</AuthAction>
    </>
  );

  return (
    <>
    <header className={`site-header${scrolled || menuOpen ? ' scrolled' : ''}`}>
      <style>{HEADER_CSS}</style>
      <a href="#main" className="site-skip">Skip to content</a>
      <div className="site-header-inner">
        <Link href="/" className="nav-logo" aria-label="Bitway FX Markets home">
          <span className="logo-mark"><Icon name="logo" size={16} strokeWidth={2.4} /></span>
          <span>Bitway FX <span className="brand-accent">Markets</span></span>
        </Link>

        <nav className="site-nav" aria-label="Main">
          {NAV.map(item => (item.children ? (
            <div key={item.href} className="site-dd">
              <Link href={item.href} className={`site-link${isActive(item.href) ? ' active' : ''}`} aria-current={isActive(item.href) ? 'page' : undefined}>
                {item.label}<Icon name="chevron" size={14} className="site-dd-chev" />
              </Link>
              <div className="site-dd-menu">
                {item.children.map(c => (
                  <Link key={c.href} href={c.href} className="site-dd-item" onClick={pick}>
                    <span className="site-dd-label">{c.label}</span>
                    <span className="site-dd-desc">{c.desc}</span>
                  </Link>
                ))}
              </div>
            </div>
          ) : (
            <Link key={item.href} href={item.href} className={`site-link${isActive(item.href) ? ' active' : ''}`} aria-current={isActive(item.href) ? 'page' : undefined}>
              {item.label}
            </Link>
          )))}
        </nav>

        <div className="site-actions">
          <button type="button" className="theme-toggle" onClick={toggleTheme} aria-label={currentTheme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'} title="Toggle theme">
            <Icon name={currentTheme === 'light' ? 'moon' : 'sun'} size={17} />
          </button>
          <div className="site-auth">{account}</div>
          <button type="button" className="site-burger" aria-expanded={menuOpen} aria-controls="site-mobile-menu"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'} onClick={() => setMenuOpen(o => !o)}>
            {menuOpen ? <Icon name="close" size={20} /> : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </header>

      {/* Outside <header>: its backdrop-filter would otherwise become the
          containing block for this fixed panel and collapse it to zero height. */}
      {menuOpen && (
        <div id="site-mobile-menu" className="site-mobile">
          <nav aria-label="Main">
            {NAV.map(item => (
              <div key={item.href} className="site-m-group">
                <Link href={item.href} className={`site-m-link${isActive(item.href) ? ' active' : ''}`} onClick={closeMenu}>{item.label}</Link>
                {item.children && (
                  <div className="site-m-sub">
                    {item.children.map(c => (
                      <Link key={c.href} href={c.href} className="site-m-sublink" onClick={closeMenu}>{c.label}</Link>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </nav>
          <div className="site-m-actions" onClick={closeMenu}>{account}</div>
        </div>
      )}
    </>
  );
}

const HEADER_CSS = `
  .site-header { position: fixed; top: 0; left: 0; right: 0; z-index: 100;
    background: color-mix(in srgb, var(--bg) 82%, transparent); backdrop-filter: saturate(160%) blur(20px); -webkit-backdrop-filter: saturate(160%) blur(20px);
    border-bottom: 1px solid var(--border); transition: box-shadow .2s var(--ease); }
  .site-header.scrolled { box-shadow: 0 10px 30px -18px rgba(0,0,0,.55); }
  .site-skip { position: absolute; left: 1rem; top: -48px; z-index: 2; padding: .5rem .85rem; border-radius: 8px; background: var(--accent); color: var(--on-accent); font-weight: 600; font-size: .85rem; }
  .site-skip:focus { top: 10px; }
  .site-header-inner { height: 64px; max-width: 1280px; margin: 0 auto; padding: 0 1.5rem; display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
  .site-header .nav-logo { flex-shrink: 0; }
  .site-nav { display: flex; align-items: center; gap: .1rem; }
  .site-link { position: relative; display: inline-flex; align-items: center; gap: .25rem; height: 38px; padding: 0 .7rem; border-radius: 9px;
    font-size: .875rem; font-weight: 500; color: var(--text2); white-space: nowrap; transition: color .15s, background-color .15s; }
  .site-link:hover { color: var(--text); background: var(--surface3); }
  .site-link.active { color: var(--text); }
  .site-link.active::after { content: ''; position: absolute; left: .7rem; right: .7rem; bottom: 3px; height: 2px; border-radius: 2px; background: var(--accent); }
  .site-dd { position: relative; }
  .site-dd-chev { opacity: .65; transition: transform .2s var(--ease); }
  .site-dd:hover .site-dd-chev, .site-dd:focus-within .site-dd-chev { transform: rotate(180deg); }
  .site-dd-menu { position: absolute; top: calc(100% + 8px); left: 50%; min-width: 270px; padding: .45rem; border-radius: 14px;
    background: var(--surface2); border: 1px solid var(--border); box-shadow: var(--shadow-pop);
    opacity: 0; visibility: hidden; transform: translate(-50%, 6px); transition: opacity .15s, transform .15s var(--ease), visibility .15s; }
  .site-dd-menu::before { content: ''; position: absolute; left: 0; right: 0; top: -12px; height: 12px; }
  .site-dd:hover .site-dd-menu, .site-dd:focus-within .site-dd-menu { opacity: 1; visibility: visible; transform: translate(-50%, 0); }
  .site-dd-item { display: flex; flex-direction: column; gap: .1rem; padding: .6rem .75rem; border-radius: 10px; transition: background-color .15s; }
  .site-dd-item:hover, .site-dd-item:focus-visible { background: var(--surface3); }
  .site-dd-label { font-size: .875rem; font-weight: 600; color: var(--text); }
  .site-dd-desc { font-size: .75rem; color: var(--text3); }
  .site-actions { display: flex; align-items: center; gap: .5rem; flex-shrink: 0; }
  .site-auth { display: flex; align-items: center; gap: .5rem; }
  .site-auth .btn { white-space: nowrap; }
  .site-burger { display: none; width: 40px; height: 40px; place-items: center; border-radius: 10px; border: 1px solid var(--border);
    background: transparent; color: var(--text); cursor: pointer; }
  .site-burger:hover { background: var(--surface3); }
  .site-mobile { position: fixed; top: 64px; left: 0; right: 0; bottom: 0; z-index: 99; overflow-y: auto; overscroll-behavior: contain;
    background: var(--bg); border-top: 1px solid var(--border); padding: .75rem 1rem 2rem; }
  .site-m-group { border-bottom: 1px solid var(--border); padding: .25rem 0; }
  .site-m-link { display: flex; align-items: center; min-height: 48px; padding: 0 .5rem; font-size: 1rem; font-weight: 600; color: var(--text); }
  .site-m-link.active { color: var(--accent); }
  .site-m-sub { display: grid; grid-template-columns: 1fr 1fr; gap: .35rem; padding: 0 0 .65rem; }
  .site-m-sublink { display: flex; align-items: center; min-height: 42px; padding: 0 .75rem; border-radius: 10px; font-size: .85rem; color: var(--text2);
    background: var(--surface); border: 1px solid var(--border); }
  .site-m-actions { display: grid; gap: .6rem; margin-top: 1.25rem; }
  .site-m-actions .btn { min-height: 46px; font-size: .95rem; }
  @media (max-width: 1120px) {
    .site-nav { display: none; }
    .site-burger { display: grid; }
  }
  @media (min-width: 1121px) { .site-mobile { display: none; } }
  @media (max-width: 560px) {
    .site-header-inner { padding: 0 1rem; }
    .site-auth { display: none; }
  }
`;
