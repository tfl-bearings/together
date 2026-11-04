// Bitway FX Markets — customer-facing app (otc). Root Directory: otc on Vercel. Needs MONGODB_URI and other env vars set on this project specifically.
import { useState, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { useRouter } from 'next/router';
import Head from 'next/head';
import Link from 'next/link';
import { Geist, Geist_Mono } from 'next/font/google';
import Icon from '../components/Icon';

const geistSans = Geist({ subsets: ['latin'], display: 'swap' });
const geistMono = Geist_Mono({ subsets: ['latin'], display: 'swap' });

const navItems = [
  { section: 'Trading', items: [
    { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
    { href: '/trade', label: 'Trade', icon: 'trade' },
    { href: '/algobot', label: 'AlgoBot', icon: 'algobot' },
    { href: '/referrals', label: 'Referrals', icon: 'referrals' },
    { href: '/history', label: 'History', icon: 'history' },
  ]},
  { section: 'Account', items: [
    { href: '/wallet', label: 'Wallet', icon: 'wallet' },
    { href: '/kyc', label: 'Verification', icon: 'verification' },
    { href: '/settings', label: 'Settings', icon: 'settings' },
    { href: '/support', label: 'Support', icon: 'support' },
  ]},
];

// Clean line icons instead of emoji — kept inline here (not a separate file)
// so there's nothing extra that can fail to make it into a deploy.
function NavIcon({ name, size = 17 }) {
  const s = { width: size, height: size };
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' };
  switch (name) {
    case 'dashboard':
      return <svg {...s} viewBox="0 0 17 17" {...common}><rect x="1.5" y="1.5" width="6" height="6" rx="1.2"/><rect x="9.5" y="1.5" width="6" height="6" rx="1.2"/><rect x="1.5" y="9.5" width="6" height="6" rx="1.2"/><rect x="9.5" y="9.5" width="6" height="6" rx="1.2"/></svg>;
    case 'trade':
      return <svg {...s} viewBox="0 0 17 17" {...common}><path d="M2 13.5V9.5L6 6L9.5 8.5L15 3"/><path d="M11 3H15V7"/></svg>;
    case 'algobot':
      return <svg {...s} viewBox="0 0 17 17" {...common}><rect x="4.5" y="6" width="8" height="7" rx="1.5"/><path d="M8.5 6V3.5" strokeLinecap="round"/><circle cx="8.5" cy="2.6" r="0.9" fill="currentColor" stroke="none"/><circle cx="6.7" cy="9.3" r="0.8" fill="currentColor" stroke="none"/><circle cx="10.3" cy="9.3" r="0.8" fill="currentColor" stroke="none"/><path d="M2.5 8V11M14.5 8V11" strokeLinecap="round"/></svg>;
    case 'referrals':
      return <svg {...s} viewBox="0 0 17 17" {...common}><circle cx="6" cy="6" r="2.3"/><path d="M2 14C2 11.2 3.8 9.5 6 9.5S10 11.2 10 14"/><circle cx="12" cy="5.5" r="1.7" strokeDasharray="0"/><path d="M14.5 12C14.5 10 13.2 8.7 11.5 8.7" strokeLinecap="round"/></svg>;
    case 'history':
      return <svg {...s} viewBox="0 0 17 17" {...common}><circle cx="8.5" cy="8.5" r="6.5"/><path d="M8.5 4.8V8.5L11 10.3"/></svg>;
    case 'wallet':
      return <svg {...s} viewBox="0 0 17 17" {...common}><rect x="1.5" y="3.5" width="14" height="10" rx="1.5"/><path d="M1.5 6.5H15.5"/><circle cx="12.3" cy="10.3" r="0.9" fill="currentColor" stroke="none"/></svg>;
    case 'verification':
      return <svg {...s} viewBox="0 0 17 17" {...common}><rect x="1.5" y="2.5" width="14" height="12" rx="1.5"/><circle cx="6" cy="7.3" r="1.6"/><path d="M3.3 12C3.3 10.2 4.5 9.2 6 9.2C7.5 9.2 8.7 10.2 8.7 12"/><path d="M10.8 6.3H13.2M10.8 9H13.2"/></svg>;
    case 'settings':
      return <svg {...s} viewBox="0 0 17 17" {...common}><circle cx="8.5" cy="8.5" r="2.6"/><path d="M8.5 1.8V3.6M8.5 13.4V15.2M15.2 8.5H13.4M3.6 8.5H1.8M13.2 3.8L11.9 5.1M5.1 11.9L3.8 13.2M13.2 13.2L11.9 11.9M5.1 5.1L3.8 3.8"/></svg>;
    case 'support':
      return <svg {...s} viewBox="0 0 17 17" {...common}><path d="M2 8.3C2 4.8 4.9 2 8.5 2C12.1 2 15 4.8 15 8.3C15 11.7 12.1 14.5 8.5 14.5C7.6 14.5 6.7 14.3 6 13.9L2.5 14.8L3.5 11.7C2.6 10.8 2 9.6 2 8.3Z"/></svg>;
    default:
      return null;
  }
}

export default function App({ Component, pageProps }) {
  const router = useRouter();
  const [walletAddress, setWalletAddress] = useState('');
  const [walletConnected, setWalletConnected] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [userEvmAddress, setUserEvmAddress] = useState('');
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState('signup'); // 'signup' | 'login' | 'forgot'
  const [resetNotice, setResetNotice] = useState(''); // "we've sent a link" message in 'forgot' mode
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [walletConnecting, setWalletConnecting] = useState(false);
  const [maintenance, setMaintenance] = useState(false);
  const [maintenanceMsg, setMaintenanceMsg] = useState('');
  const [theme, setTheme] = useState(null); // null until read from <html data-theme> (set pre-paint by _document)
  const [showMore, setShowMore] = useState(false); // phone "More" sheet

  // Close the sheet whenever the route changes, and stop the page scrolling behind it.
  useEffect(() => { setShowMore(false); }, [router.asPath]);
  useEffect(() => {
    document.body.style.overflow = showMore ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [showMore]);

  useEffect(() => {
    // Capture a referral code the moment it shows up in the URL, on any
    // page — persisted so it survives however many pages they browse
    // before actually signing up.
    if (router.query.ref && typeof window !== 'undefined') {
      localStorage.setItem('bfxm_ref', router.query.ref.toString());
    }
  }, [router.query.ref]);

  useEffect(() => {
    fetch('/api/session').then(r => r.json()).then(d => {
      if (d.loggedIn) {
        setWalletAddress(d.walletAddress);
        setUserEmail(d.email || '');
        setUserEvmAddress(d.evmAddress || '');
        setWalletConnected(true);
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    setTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
  }, []);

  useEffect(() => {
    if (!theme) return;
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('theme', theme); } catch (_) {}
  }, [theme]);

  // Circular reveal from the toggle where the browser supports View Transitions.
  const toggleTheme = (e) => {
    const next = theme === 'light' ? 'dark' : 'light';
    const apply = () => {
      document.documentElement.setAttribute('data-theme', next);
      flushSync(() => setTheme(next));
    };
    if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { apply(); return; }
    const x = e?.clientX || window.innerWidth - 40;
    const y = e?.clientY || 30;
    const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    document.startViewTransition(apply).ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: 450, easing: 'cubic-bezier(.2,.8,.2,1)', pseudoElement: '::view-transition-new(root)' },
      );
    }).catch(() => {});
  };

  useEffect(() => {
    fetch('/api/maintenance-status').then(r => r.json()).then(d => {
      setMaintenance(d.enabled || false);
      setMaintenanceMsg(d.message || '');
    }).catch(() => {});
  }, []);

  const submitAuth = async () => {
    setAuthError('');
    if (!authEmail.trim() || !authPassword) { setAuthError('Enter your email and password.'); return; }
    setAuthLoading(true);
    try {
      const body = { email: authEmail.trim(), password: authPassword };
      if (authMode === 'signup') {
        const storedRef = typeof window !== 'undefined' ? localStorage.getItem('bfxm_ref') : null;
        if (storedRef) body.ref = storedRef;
      }
      const res = await fetch(`/api/${authMode === 'signup' ? 'signup' : 'login'}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.success) {
        setWalletAddress(data.walletAddress);
        setUserEmail(data.email);
        setWalletConnected(true);
        setShowAuthModal(false);
        setAuthEmail(''); setAuthPassword('');
        router.push('/dashboard');
      } else {
        setAuthError(data.error || 'Something went wrong.');
      }
    } catch (e) { setAuthError('Network error. Please try again.'); }
    setAuthLoading(false);
  };

  // Switches the sign-in dialog between sign up, log in and forgot password.
  const switchAuthMode = (mode) => { setAuthMode(mode); setAuthError(''); setResetNotice(''); };

  // "Forgot password?": asks the server to email a one-time reset link. The
  // reply is the same whether or not the email has an account.
  const submitForgot = async () => {
    setAuthError(''); setResetNotice('');
    if (!authEmail.trim()) { setAuthError('Enter the email you signed up with.'); return; }
    setAuthLoading(true);
    try {
      const res = await fetch('/api/password-reset/request', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: authEmail.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) setResetNotice(data.message);
      else setAuthError(data.error || 'Something went wrong. Please try again.');
    } catch (e) { setAuthError('Network error. Please try again.'); }
    setAuthLoading(false);
  };

  const logout = async () => {
    await fetch('/api/logout', { method: 'POST' }).catch(() => {});
    setWalletAddress(''); setUserEmail(''); setUserEvmAddress(''); setWalletConnected(false);
    router.push('/');
  };

  const connectEvmWallet = async () => {
    setAuthError('');
    if (!window.ethereum) {
      setAuthError('No EVM wallet found. Install MetaMask or a similar browser wallet.');
      return;
    }
    setWalletConnecting(true);
    try {
      const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
      const address = accounts[0];
      const nonceRes = await fetch('/api/wallet-nonce', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ address }),
      });
      const { message, error: nonceError } = await nonceRes.json();
      if (nonceError) { setAuthError(nonceError); setWalletConnecting(false); return; }

      const signature = await window.ethereum.request({
        method: 'personal_sign', params: [message, address],
      });

      const loginRes = await fetch('/api/wallet-login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ address, signature }),
      });
      const data = await loginRes.json();
      if (data.success) {
        setWalletAddress(data.walletAddress);
        setUserEvmAddress(data.evmAddress);
        setWalletConnected(true);
        setShowAuthModal(false);
        router.push('/dashboard');
      } else {
        setAuthError(data.error || 'Wallet sign-in failed.');
      }
    } catch (e) {
      if (e.code === 4001) setAuthError('Request cancelled.');
      else setAuthError('Wallet sign-in failed. Please try again.');
    }
    setWalletConnecting(false);
  };

  const isPublicPage = [
    '/', '/about', '/markets', '/platform', '/resources', '/faq', '/contact',
    '/terms', '/privacy', '/risk-disclaimer', '/refund-policy', '/reset-password',
  ].includes(router.pathname);
  // Public pages draw their own header (components/SiteHeader); these let its
  // Log In / Open Account buttons open the sign-in dialog below.
  const openAuth = (mode) => { switchAuthMode(mode); setShowAuthModal(true); };
  const publicPageProps = {
    walletConnected, userEmail, theme,
    onToggleTheme: toggleTheme,
    onLogin: () => openAuth('login'),
    onSignup: () => openAuth('signup'),
    onForgotPassword: () => openAuth('forgot'),
    // A password reset ends every session server-side; mirror that here.
    onSessionEnded: () => { setWalletAddress(''); setUserEmail(''); setUserEvmAddress(''); setWalletConnected(false); },
  };
  const accountLabel = userEmail || (userEvmAddress ? `${userEvmAddress.slice(0,6)}...${userEvmAddress.slice(-4)}` : 'Account');

  if (maintenance && !isPublicPage) {
    return (
      <div style={{ minHeight:'100vh', background:'#06091a', display:'flex', alignItems:'center', justifyContent:'center', padding:'2rem', fontFamily: geistSans.style.fontFamily }}>
        <div style={{ textAlign:'center', maxWidth:'480px' }}>
          <div style={{ fontSize:'1.6rem', fontWeight:700, letterSpacing:'-.02em', color:'#ECEFF4', marginBottom:'1.25rem' }}>
            Bitway FX <span style={{ color:'#00D4FF' }}>Markets</span>
          </div>
          <div style={{ background:'rgba(245,181,68,0.1)', border:'1px solid rgba(245,181,68,0.25)', borderRadius:16, padding:'1.5rem' }}>
            <div style={{ fontSize:'1.05rem', fontWeight:600, color:'#F5B544', marginBottom:'0.5rem' }}>Under maintenance</div>
            <div style={{ color:'#A1A9B7', fontSize:'0.9rem', lineHeight:1.6 }}>{maintenanceMsg || "Bitway FX Markets is under maintenance. We'll be back shortly."}</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </Head>
      <style>{`
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        /* ---------- Theme tokens ---------- */
        :root {
          color-scheme: dark;
          --font-sans: ${geistSans.style.fontFamily}, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif;
          --font-mono: ${geistMono.style.fontFamily}, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          --bg: #06091a; --surface: #0c1225; --surface2: #111a2e; --surface3: #182440; --raised: #1c2845;
          --border: #1e2e4c; --border-strong: #2a4065;
          --text: #e4e8f1; --text2: #8494b2; --text3: #5a6d8e;
          --accent: #00D4FF; --accent-hover: #33DFFF; --accent-bg: rgba(0,212,255,0.10); --on-accent: #001825;
          --danger: #F75467; --danger-bg: rgba(247,84,103,0.10); --on-danger: #23060D;
          --warning: #F5B544; --warning-bg: rgba(245,181,68,0.10);
          --info: #4DA2FF; --info-bg: rgba(77,162,255,0.10);
          --ring: rgba(0,212,255,0.35); --glow: rgba(0,212,255,0.06);
          --chart-grid: rgba(255,255,255,0.04);
          --overlay: rgba(0,0,0,0.65);
          --shadow-card: inset 0 1px 0 rgba(255,255,255,0.03), 0 1px 2px rgba(0,0,0,0.4);
          --shadow-pop: 0 0 0 1px rgba(255,255,255,0.05), 0 24px 60px -12px rgba(0,0,0,0.75);
          --ease: cubic-bezier(.2,.8,.2,1);
        }
        [data-theme="light"] {
          color-scheme: light;
          --bg: #f3f5f9; --surface: #ebeef4; --surface2: #FFFFFF; --surface3: #e2e6ef; --raised: #FFFFFF;
          --border: #d8dce6; --border-strong: #c4cad8;
          --text: #0c1325; --text2: #4a5568; --text3: #7a8599;
          --accent: #0891B2; --accent-hover: #0E7490; --accent-bg: rgba(8,145,178,0.08); --on-accent: #FFFFFF;
          --danger: #D42D4E; --danger-bg: rgba(212,45,78,0.08); --on-danger: #FFFFFF;
          --warning: #B36800; --warning-bg: rgba(179,104,0,0.10);
          --info: #2B7FD4; --info-bg: rgba(43,127,212,0.08);
          --ring: rgba(8,145,178,0.25); --glow: rgba(8,145,178,0.05);
          --chart-grid: rgba(0,0,0,0.05);
          --overlay: rgba(0,0,0,0.30);
          --shadow-card: 0 1px 2px rgba(0,0,0,0.04), 0 1px 3px rgba(0,0,0,0.05);
          --shadow-pop: 0 0 0 1px rgba(0,0,0,0.05), 0 24px 60px -12px rgba(0,0,0,0.22);
        }

        html { -webkit-text-size-adjust: 100%; }
        html, body { min-height: 100%; background: var(--bg); color: var(--text); font-family: var(--font-sans); -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; }
        body { line-height: 1.5; }
        a { color: inherit; text-decoration: none; }
        ::selection { background: var(--accent-bg); }
        * { scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
        :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
        ::view-transition-old(root), ::view-transition-new(root) { animation: none; mix-blend-mode: normal; }

        /* ---------- Navbar ---------- */
        .navbar { position: fixed; top: 0; left: 0; right: 0; height: 60px; display: flex; align-items: center; justify-content: space-between; padding: 0 1.25rem; z-index: 100;
          background: color-mix(in srgb, var(--bg) 78%, transparent); backdrop-filter: saturate(160%) blur(16px); -webkit-backdrop-filter: saturate(160%) blur(16px); border-bottom: 1px solid var(--border); }
        .nav-logo { display: flex; align-items: center; gap: .6rem; font-weight: 700; font-size: .95rem; letter-spacing: -.01em; color: var(--text); }
        .nav-logo .brand-accent { color: var(--accent); }
        .logo-mark { width: 28px; height: 28px; border-radius: 9px; display: grid; place-items: center; color: var(--on-accent);
          background: linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 55%, var(--info)));
          box-shadow: inset 0 1px 0 rgba(255,255,255,0.3), 0 6px 16px -6px var(--ring); }
        .nav-actions { display: flex; align-items: center; gap: .5rem; }
        .connect-btn { background: var(--accent); color: var(--on-accent); font-weight: 600; font-size: .8125rem; min-height: 34px; padding: 0 1rem; border: none; border-radius: 10px; cursor: pointer; font-family: inherit; }
        .theme-toggle { width: 36px; height: 36px; display: grid; place-items: center; background: transparent; color: var(--text2); border: 1px solid var(--border); border-radius: 10px; cursor: pointer; transition: background-color .15s, color .15s; }
        .theme-toggle:hover { background: var(--surface3); color: var(--text); }
        .account-chip { display: flex; align-items: center; gap: .5rem; height: 36px; padding: 0 .65rem 0 .3rem; margin-left: .25rem; border-radius: 999px; border: 1px solid var(--border); background: var(--surface2);
          color: var(--text2); font: 500 .8125rem var(--font-sans); cursor: pointer; transition: border-color .15s, color .15s; max-width: 260px; }
        .account-chip:hover { border-color: var(--border-strong); color: var(--text); }
        .account-chip .avatar { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; flex-shrink: 0; background: var(--accent-bg); color: var(--accent); font-weight: 700; font-size: .75rem; }
        .account-chip .label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

        /* ---------- Layout ---------- */
        .main-layout { display: flex; padding-top: 60px; min-height: 100vh; min-height: 100dvh; }
        .main-layout::before { content: ''; position: fixed; inset: 0 0 auto 0; height: 520px; pointer-events: none; z-index: 0;
          background: radial-gradient(900px 380px at 78% -140px, var(--glow), transparent 70%); }
        .sidebar { width: 236px; position: fixed; top: 60px; left: 0; bottom: 0; padding: 1.25rem .85rem; overflow-y: auto; z-index: 50;
          border-right: 1px solid var(--border); background: color-mix(in srgb, var(--bg) 70%, transparent); }
        .nav-section { margin-bottom: 1.4rem; }
        .nav-section-label { font-size: .6875rem; font-weight: 500; letter-spacing: .06em; text-transform: uppercase; color: var(--text3); padding: 0 .75rem; margin-bottom: .45rem; }
        .nav-item { position: relative; display: flex; align-items: center; gap: .7rem; height: 38px; padding: 0 .75rem; border-radius: 10px; font-size: .875rem; font-weight: 500; color: var(--text2); margin-bottom: 2px;
          transition: background-color .15s var(--ease), color .15s var(--ease); }
        .nav-item svg { color: var(--text3); transition: color .15s; flex-shrink: 0; }
        .nav-item:hover { background: var(--surface3); color: var(--text); }
        .nav-item:hover svg { color: var(--text2); }
        .nav-item.active { background: var(--surface2); color: var(--text); box-shadow: var(--shadow-card), inset 0 0 0 1px var(--border); }
        .nav-item.active svg { color: var(--accent); }
        .nav-item.active::before { content: ''; position: absolute; left: -.85rem; top: 10px; bottom: 10px; width: 3px; border-radius: 0 3px 3px 0; background: var(--accent); }
        .content { position: relative; z-index: 1; margin-left: 236px; flex: 1; min-width: 0; padding: 2rem 2.25rem 3rem; max-width: calc(100vw - 236px); }

        /* ---------- Page header ---------- */
        .page-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 1rem; flex-wrap: wrap; margin-bottom: 1.5rem; }
        .page-title { font-size: 1.625rem; font-weight: 600; letter-spacing: -.03em; line-height: 1.2; }
        .page-sub { color: var(--text2); font-size: .875rem; margin-top: .3rem; }
        .section-head { display: flex; align-items: center; justify-content: space-between; gap: .75rem; flex-wrap: wrap; margin-bottom: .75rem; }
        .section-title { font-size: .9375rem; font-weight: 600; letter-spacing: -.01em; display: flex; align-items: center; gap: .5rem; }

        /* ---------- Cards ---------- */
        .card { background: var(--surface2); border: 1px solid var(--border); border-radius: 16px; padding: 1.25rem; box-shadow: var(--shadow-card); }
        .card-title, .stat-label { font-size: .8125rem; font-weight: 500; color: var(--text2); margin-bottom: .5rem; display: flex; align-items: center; gap: .4rem; }
        .card-value, .stat-value { font-size: 1.75rem; font-weight: 600; letter-spacing: -.025em; line-height: 1.15; font-variant-numeric: tabular-nums; }
        .card-value.green { color: var(--accent); }
        .card-value.red { color: var(--danger); }
        .card-sub { font-size: .75rem; color: var(--text3); margin-top: .35rem; }
        .card-head { display: flex; align-items: center; justify-content: space-between; gap: .75rem; flex-wrap: wrap; padding: 1rem 1.25rem; border-bottom: 1px solid var(--border); }
        .link-card { display: flex; align-items: center; gap: .9rem; transition: border-color .15s var(--ease), transform .15s var(--ease), box-shadow .15s var(--ease); }
        .link-card:hover { border-color: var(--border-strong); transform: translateY(-1px); }
        .link-card .chev { margin-left: auto; color: var(--text3); transition: transform .15s var(--ease), color .15s; }
        .link-card:hover .chev { transform: translateX(2px); color: var(--text); }
        .icon-tile { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; flex-shrink: 0; background: var(--accent-bg); color: var(--accent); }
        .meter { height: 4px; border-radius: 999px; background: var(--surface3); overflow: hidden; margin-top: .65rem; }
        .meter > span { display: block; height: 100%; border-radius: inherit; background: var(--accent); }

        /* ---------- Demo onboarding ---------- */
        .demo-banner { display: flex; align-items: center; gap: .6rem; flex-wrap: wrap; margin-bottom: 1rem; padding: .7rem 1rem; border-radius: 12px; font-size: .8125rem; line-height: 1.4;
          background: var(--warning-bg); border: 1px solid color-mix(in srgb, var(--warning) 30%, transparent); color: var(--text); }
        .demo-banner > svg { color: var(--warning); flex-shrink: 0; }
        .demo-banner strong { color: var(--warning); font-weight: 600; }
        .demo-banner-cta { margin-left: auto; display: inline-flex; align-items: center; gap: .3rem; font-weight: 600; color: var(--accent); white-space: nowrap; }
        .demo-banner-cta:hover { text-decoration: underline; text-underline-offset: 2px; }
        .demo-guide { position: relative; margin-bottom: 1.25rem; }
        .demo-guide-x { position: absolute; top: .6rem; right: .6rem; }
        .demo-steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: .75rem; }
        .demo-step { display: flex; align-items: flex-start; gap: .6rem; padding: .75rem .85rem; border-radius: 12px; border: 1px solid var(--border); background: var(--surface); transition: border-color .15s, background-color .15s; }
        .demo-step.current { border-color: color-mix(in srgb, var(--accent) 45%, transparent); background: var(--accent-bg); }
        .demo-step.done { opacity: .75; }
        .demo-step-mark { flex-shrink: 0; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; font-size: .75rem; font-weight: 700; font-variant-numeric: tabular-nums;
          background: var(--surface3); color: var(--text2); border: 1px solid var(--border); }
        .demo-step.current .demo-step-mark { background: var(--accent); color: var(--on-accent); border-color: transparent; }
        .demo-step.done .demo-step-mark { background: var(--accent); color: var(--on-accent); border-color: transparent; }
        .demo-step-label { font-size: .8125rem; font-weight: 600; }
        .demo-step.done .demo-step-label { text-decoration: line-through; text-decoration-color: var(--text3); }
        .demo-step-hint { font-size: .72rem; color: var(--text3); margin-top: .15rem; line-height: 1.4; }
        .demo-guide-done { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; padding-right: 1.75rem; }
        @media (max-width: 768px) {
          .demo-steps { grid-template-columns: 1fr; gap: .5rem; }
          .demo-banner-cta { margin-left: 0; }
        }
        .grid-4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 1rem; }
        .grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; }
        .grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }

        /* ---------- Buttons ---------- */
        .btn { display: inline-flex; align-items: center; justify-content: center; gap: .45rem; font-family: inherit; font-weight: 600; font-size: .8125rem; line-height: 1.2; min-height: 38px; padding: .5rem 1rem;
          border-radius: 10px; border: 1px solid transparent; cursor: pointer; white-space: nowrap; -webkit-tap-highlight-color: transparent;
          transition: background-color .15s var(--ease), border-color .15s var(--ease), color .15s var(--ease), box-shadow .15s var(--ease), transform .1s var(--ease), filter .15s; }
        .btn:active:not(:disabled) { transform: scale(.98); }
        .btn-primary { background: var(--accent); color: var(--on-accent); box-shadow: inset 0 1px 0 rgba(255,255,255,0.22), 0 1px 2px rgba(0,0,0,0.15), 0 8px 20px -10px var(--ring); }
        .btn-primary:hover:not(:disabled) { background: var(--accent-hover); }
        .btn-secondary { background: var(--surface2); color: var(--text); border-color: var(--border-strong); box-shadow: 0 1px 2px rgba(0,0,0,0.06); }
        .btn-secondary:hover:not(:disabled) { background: var(--surface3); }
        .btn-ghost { background: transparent; color: var(--text2); }
        .btn-ghost:hover:not(:disabled) { background: var(--surface3); color: var(--text); }
        .btn-danger { background: var(--danger-bg); color: var(--danger); border-color: color-mix(in srgb, var(--danger) 22%, transparent); }
        .btn-danger:hover:not(:disabled) { background: color-mix(in srgb, var(--danger) 18%, transparent); }
        .btn-buy { background: var(--accent); color: var(--on-accent); font-weight: 700; box-shadow: inset 0 1px 0 rgba(255,255,255,0.22), 0 8px 20px -10px var(--accent); }
        .btn-buy:hover:not(:disabled) { background: var(--accent-hover); }
        .btn-sell { background: var(--danger); color: var(--on-danger); font-weight: 700; box-shadow: inset 0 1px 0 rgba(255,255,255,0.18), 0 8px 20px -10px var(--danger); }
        .btn-sell:hover:not(:disabled) { filter: brightness(1.07); }
        .btn:disabled { opacity: .45; cursor: not-allowed; }
        .btn-full { width: 100%; min-height: 44px; }
        .btn-sm { min-height: 30px; padding: .3rem .7rem; font-size: .78rem; border-radius: 8px; }
        .icon-btn { width: 32px; height: 32px; display: grid; place-items: center; flex-shrink: 0; border-radius: 9px; border: none; background: transparent; color: var(--text2); cursor: pointer; transition: background-color .15s, color .15s; }
        .icon-btn:hover { background: var(--surface3); color: var(--text); }
        .link-btn { background: none; border: none; padding: 0; font: inherit; font-weight: 600; color: var(--accent); cursor: pointer; }
        .link-btn:hover { text-decoration: underline; text-underline-offset: 2px; }

        /* ---------- Segmented controls & chips ---------- */
        .seg { display: inline-flex; align-items: center; gap: 2px; padding: 3px; background: var(--surface); border: 1px solid var(--border); border-radius: 12px; max-width: 100%; overflow-x: auto; scrollbar-width: none; }
        .seg::-webkit-scrollbar { display: none; }
        .seg > button { height: 32px; padding: 0 .9rem; border-radius: 9px; border: none; background: transparent; color: var(--text2); font: 500 .8125rem var(--font-sans); cursor: pointer; white-space: nowrap; flex-shrink: 0;
          transition: background-color .15s var(--ease), color .15s var(--ease), box-shadow .15s var(--ease); }
        .seg > button:hover { color: var(--text); }
        .seg > button.active { background: var(--raised); color: var(--text); box-shadow: 0 1px 2px rgba(0,0,0,0.12), inset 0 0 0 1px var(--border); }
        .chip { flex: 1; height: 28px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface); color: var(--text2); font: 500 .75rem var(--font-sans); cursor: pointer; font-variant-numeric: tabular-nums;
          transition: background-color .15s, border-color .15s, color .15s; }
        .chip:hover { border-color: var(--border-strong); background: var(--surface3); color: var(--text); }
        .chip-active, .chip-active:hover { border-color: var(--accent); background: var(--accent-bg); color: var(--accent); }

        /* ---------- Alerts ---------- */
        .alert { display: flex; align-items: flex-start; gap: .7rem; padding: .85rem 1rem; border-radius: 12px; border: 1px solid; font-size: .8125rem; line-height: 1.55; margin-bottom: 1rem; }
        .alert > svg { flex-shrink: 0; margin-top: 1px; }
        .alert .alert-body { flex: 1; min-width: 0; }
        .alert .alert-title { font-weight: 600; color: var(--text); margin-bottom: .1rem; }
        .alert a { color: inherit; font-weight: 600; text-decoration: underline; text-underline-offset: 2px; }
        .alert-info { background: var(--info-bg); border-color: color-mix(in srgb, var(--info) 22%, transparent); color: var(--text); }
        .alert-info > svg { color: var(--info); }
        .alert-warning { background: var(--warning-bg); border-color: color-mix(in srgb, var(--warning) 28%, transparent); color: var(--warning); }
        .alert-danger { background: var(--danger-bg); border-color: color-mix(in srgb, var(--danger) 24%, transparent); color: var(--danger); }
        .alert-success { background: var(--accent-bg); border-color: color-mix(in srgb, var(--accent) 24%, transparent); color: var(--accent); }

        /* ---------- Badges ---------- */
        .badge { display: inline-flex; align-items: center; gap: .3rem; height: 22px; padding: 0 .55rem; border-radius: 999px; font-size: .6875rem; font-weight: 600; letter-spacing: .02em; white-space: nowrap; }
        .badge-green { background: var(--accent-bg); color: var(--accent); }
        .badge-red { background: var(--danger-bg); color: var(--danger); }
        .badge-blue { background: var(--info-bg); color: var(--info); }
        .badge-yellow { background: var(--warning-bg); color: var(--warning); }
        .badge-neutral { background: var(--surface3); color: var(--text2); }

        /* ---------- Table ---------- */
        .table-wrap { overflow-x: auto; }
        table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: .8125rem; }
        th { text-align: left; padding: .75rem 1rem; font-size: .75rem; font-weight: 500; color: var(--text3); border-bottom: 1px solid var(--border); white-space: nowrap; }
        td { padding: .8rem 1rem; border-bottom: 1px solid var(--border); font-variant-numeric: tabular-nums; }
        th:first-child, td:first-child { padding-left: 1.25rem; }
        th:last-child, td:last-child { padding-right: 1.25rem; }
        tr:last-child td { border-bottom: none; }
        tbody tr td { transition: background-color .12s; }
        tbody tr:hover td { background: var(--surface); }

        /* ---------- Inputs ---------- */
        .input { background: var(--surface); border: 1px solid var(--border); border-radius: 10px; min-height: 40px; padding: .6rem .85rem; color: var(--text); font-family: inherit; font-size: .875rem; width: 100%; outline: none;
          transition: border-color .15s, box-shadow .15s, background-color .15s; }
        .input::placeholder { color: var(--text3); }
        .input:hover { border-color: var(--border-strong); }
        .input:focus { border-color: var(--accent); background: var(--surface2); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent); }
        .input[type=number] { -moz-appearance: textfield; appearance: textfield; }
        .input[type=number]::-webkit-inner-spin-button, .input[type=number]::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
        .input-label { font-size: .8125rem; color: var(--text2); margin-bottom: .4rem; font-weight: 500; }
        .code-box { font-family: var(--font-mono); font-size: .8rem; background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: .7rem .85rem; word-break: break-all; color: var(--text); }

        /* ---------- Modal ---------- */
        .modal-overlay { position: fixed; inset: 0; background: var(--overlay); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 1rem; animation: fadeIn .18s var(--ease); }
        .modal { position: relative; background: var(--surface2); border: 1px solid var(--border); border-radius: 20px; width: 100%; max-width: 480px; max-height: calc(100vh - 2rem); overflow-y: auto; box-shadow: var(--shadow-pop); animation: popIn .22s var(--ease); }
        .modal-hd { padding: 1.35rem 1.5rem 1rem; border-bottom: 1px solid var(--border); }
        .modal-title { font-weight: 600; font-size: 1.0625rem; letter-spacing: -.015em; }
        .modal-sub { color: var(--text2); font-size: .8125rem; margin-top: .25rem; }
        .modal-body { padding: 1.25rem 1.5rem; }
        .modal-footer { padding: .75rem 1.5rem 1.25rem; display: flex; justify-content: flex-end; gap: .75rem; }

        /* ---------- Bottom nav (mobile) ---------- */
        .bottom-nav { display: none; position: fixed; bottom: 0; left: 0; right: 0; z-index: 100; border-top: 1px solid var(--border);
          background: color-mix(in srgb, var(--surface2) 84%, transparent); backdrop-filter: saturate(160%) blur(18px); -webkit-backdrop-filter: saturate(160%) blur(18px); }
        .bn-item { display: flex; flex-direction: column; align-items: center; gap: .2rem; font-size: .625rem; font-weight: 500; color: var(--text3); padding: .2rem .5rem; min-width: 48px; cursor: pointer; }
        .bn-item.active { color: var(--accent); }
        .bn-icon { display: grid; place-items: center; width: 48px; height: 28px; border-radius: 999px; transition: background-color .2s var(--ease); }
        .bn-item.active .bn-icon { background: var(--accent-bg); }

        /* ---------- Misc ---------- */
        .empty-state { padding: 2.5rem 1.5rem; text-align: center; color: var(--text2); font-size: .875rem; }
        .empty-icon { width: 48px; height: 48px; margin: 0 auto 1rem; border-radius: 14px; display: grid; place-items: center; background: var(--surface); border: 1px solid var(--border); color: var(--text2); box-shadow: var(--shadow-card); }
        .empty-title { font-weight: 600; font-size: 1rem; color: var(--text); margin-bottom: .35rem; }
        .gate { min-height: 60vh; display: flex; align-items: center; justify-content: center; text-align: center; }
        .gate .empty-state { max-width: 360px; }
        .gate .btn { margin-top: 1.25rem; }
        .divider { height: 1px; background: var(--border); margin: 1rem 0; }
        .green { color: var(--accent); }
        .red { color: var(--danger); }
        .muted { color: var(--text2); }
        .mono { font-family: var(--font-mono); font-variant-numeric: tabular-nums; letter-spacing: -.01em; }
        .num { font-variant-numeric: tabular-nums; }
        .live-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 3px var(--accent-bg); flex-shrink: 0; }

        /* ---------- Trade page: chart-first layout ---------- */
        .trade-topbar { display: flex; align-items: center; justify-content: space-between; gap: .75rem; padding: .5rem 1rem; background: var(--surface2); border-bottom: 1px solid var(--border); flex-wrap: wrap; min-height: 48px; }
        .asset-trigger { display: flex; align-items: center; gap: .4rem; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: .25rem .6rem .25rem .3rem; cursor: pointer; font-family: inherit; color: var(--text); }
        .asset-trigger:hover { border-color: var(--border-strong); }
        .pill-sm { min-height: 28px !important; padding: 0 .6rem !important; font-size: .72rem !important; }
        .chart-main { width: 100%; }
        .chart-main .chart-box { height: calc(100vh - 280px); min-height: 300px; width: 100%; }
        .chart-fullscreen { position: fixed; inset: 0; z-index: 9999; background: var(--bg); }
        .chart-fullscreen .chart-box { height: calc(100vh - 48px) !important; }
        .trade-bar { display: flex; align-items: center; gap: .75rem; padding: .5rem 1rem; background: var(--surface2); border-bottom: 1px solid var(--border); flex-wrap: wrap; }
        .trade-bar-left { display: flex; align-items: center; gap: .5rem; flex: 1 1 auto; min-width: 0; flex-wrap: wrap; }
        .trade-bar-buttons { display: flex; gap: .5rem; flex-shrink: 0; }
        .trade-btn { display: flex; flex-direction: column; align-items: center; min-width: 100px; padding: .4rem .75rem; gap: 0; line-height: 1.2; }
        .trade-btn-label { font-size: .72rem; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
        .trade-btn-price { font-size: .9rem; font-weight: 700; }
        .seg-sm > button { height: 30px !important; font-size: .72rem !important; padding: 0 .6rem !important; }
        .seg-xs { display: inline-flex; align-items: center; gap: 1px; padding: 2px; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; }
        .seg-xs > button { height: 24px; padding: 0 .45rem; border-radius: 6px; border: none; background: transparent; color: var(--text3); font: 500 .65rem var(--font-sans); cursor: pointer; white-space: nowrap; transition: background-color .15s var(--ease), color .15s var(--ease); }
        .seg-xs > button.active { background: var(--accent-bg); color: var(--accent); }
        .order-type-select { height: 30px; padding: 0 .5rem; border-radius: 8px; border: 1px solid var(--border); background: var(--surface); color: var(--text); font: 500 .75rem var(--font-sans); cursor: pointer; }
        .lot-input-row { display: flex; align-items: center; gap: .3rem; }
        .lot-mini-input { width: 80px !important; min-height: 30px !important; padding: .25rem .4rem !important; font-size: .8rem !important; }
        .pos-tabs { display: flex; align-items: center; gap: 0; border-bottom: 2px solid var(--border); background: var(--surface2); padding: 0 1rem; }
        .pos-tabs > button { height: 40px; padding: 0 1rem; border: none; background: none; color: var(--text3); font: 500 .8125rem var(--font-sans); cursor: pointer; border-bottom: 2px solid transparent; margin-bottom: -2px; transition: color .15s, border-color .15s; }
        .pos-tabs > button.active { color: var(--text); border-bottom-color: var(--accent); }
        .pos-tabs > button:hover { color: var(--text); }
        .tf-row { display: flex; align-items: center; gap: .25rem; padding: .55rem .9rem; border-bottom: 1px solid var(--border); overflow-x: auto; scrollbar-width: none; }
        .tf-row::-webkit-scrollbar { display: none; }
        .tf-btn { flex-shrink: 0; height: 28px; padding: 0 .6rem; border-radius: 7px; border: none; background: transparent; color: var(--text3); font: 500 .75rem var(--font-mono); cursor: pointer; transition: background-color .15s, color .15s; }
        .tf-btn:hover { color: var(--text); background: var(--surface3); }
        .tf-btn.active { color: var(--text); background: var(--raised); box-shadow: inset 0 0 0 1px var(--border); }
        .asset-list { max-height: 400px; overflow-y: auto; }
        .asset-row { display: flex; align-items: center; width: 100%; gap: .6rem; padding: .6rem .6rem; border-radius: 10px; border: none; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; transition: background-color .12s; }
        .asset-row:hover { background: var(--surface3); }
        .asset-row.selected { background: var(--accent-bg); }
        .asset-price { width: 110px; text-align: right; }
        .asset-change { width: 80px; text-align: right; }
        .asset-spread { width: 60px; text-align: right; }
        .side-toggle { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; background: var(--surface); border: 1px solid var(--border); border-radius: 12px; margin-bottom: 1.25rem; }
        .side-toggle button { height: 38px; border: none; border-radius: 9px; background: transparent; color: var(--text2); font: 700 .8125rem var(--font-sans); letter-spacing: .02em; cursor: pointer; transition: background-color .15s var(--ease), color .15s var(--ease), box-shadow .15s; }
        .side-toggle button:hover { color: var(--text); }
        .side-toggle button.on-buy { background: var(--accent); color: var(--on-accent); box-shadow: 0 6px 16px -8px var(--accent); }
        .side-toggle button.on-sell { background: var(--danger); color: var(--on-danger); box-shadow: 0 6px 16px -8px var(--danger); }
        .pill { display: inline-flex; align-items: center; gap: .5rem; min-height: 36px; padding: 0 .9rem; border-radius: 999px; border: 1px solid var(--border); background: var(--surface2); font-size: .8125rem; color: var(--text2); white-space: nowrap; }
        .pill strong { color: var(--text); font-weight: 600; font-variant-numeric: tabular-nums; }
        button.pill { font-family: inherit; font-weight: 500; cursor: pointer; transition: border-color .15s, background-color .15s, color .15s; }
        button.pill:hover { border-color: var(--border-strong); color: var(--text); }
        .pill.warn { background: var(--warning-bg); border-color: color-mix(in srgb, var(--warning) 35%, transparent); color: var(--warning); }
        .pill.warn strong { color: var(--warning); }
        .switch { width: 40px; height: 22px; border-radius: 11px; border: none; cursor: pointer; position: relative; background: var(--border-strong); transition: background-color .15s; flex-shrink: 0; }
        .switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,0.25); transition: transform .18s var(--ease); }
        .switch.on { background: var(--warning); }
        .switch.on::after { transform: translateX(18px); }

        /* ---------- "More" sheet (phones) ---------- */
        .sheet-overlay { position: fixed; inset: 0; background: var(--overlay); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); z-index: 1100; animation: fadeIn .18s var(--ease); }
        .sheet { position: fixed; left: 0; right: 0; bottom: 0; z-index: 1101; background: var(--surface2); border-top: 1px solid var(--border-strong); border-radius: 24px 24px 0 0; padding: .6rem 1rem calc(1rem + env(safe-area-inset-bottom)); animation: sheetUp .24s var(--ease); max-height: 85vh; max-height: 85dvh; overflow-y: auto; box-shadow: var(--shadow-pop); }
        .sheet-grip { width: 38px; height: 4px; border-radius: 2px; background: var(--border-strong); margin: 0 auto .9rem; }
        .sheet-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: .6rem; margin-bottom: 1rem; }
        .sheet-tile { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .45rem; min-height: 80px; padding: .6rem .3rem; border-radius: 14px; background: var(--surface); border: 1px solid var(--border); color: var(--text2); font-size: .74rem; font-weight: 500; text-align: center; }
        .sheet-tile.active { color: var(--accent); border-color: color-mix(in srgb, var(--accent) 30%, transparent); background: var(--accent-bg); }
        .sheet-account { display: flex; align-items: center; justify-content: space-between; gap: .75rem; padding: .85rem 1rem; background: var(--surface); border: 1px solid var(--border); border-radius: 14px; }

        @keyframes sheetUp { from { transform: translateY(100%); } to { transform: none; } }
        @keyframes fadeIn { from { opacity: 0; } }
        @keyframes popIn { from { opacity: 0; transform: translateY(8px) scale(.98); } }
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes pulse { 0%,100% { opacity:1; } 50% { opacity:.4; } }
        .spinner { width: 20px; height: 20px; border: 2px solid var(--border-strong); border-top-color: var(--accent); border-radius: 50%; animation: spin .8s linear infinite; }
        .spin { animation: spin .8s linear infinite; }

        /* ---------- Tablet and below ---------- */
        @media (max-width: 1024px) {
          .grid-4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .chart-main .chart-box { height: calc(100vh - 320px); min-height: 260px; }
        }

        /* ---------- Phones ---------- */
        @media (max-width: 768px) {
          html, body { -webkit-tap-highlight-color: transparent; }
          body { overflow-x: hidden; }

          /* Top bar: keep logo, theme, Deposit. Withdraw + account live in the More sheet. */
          .navbar { padding: env(safe-area-inset-top) .9rem 0; height: calc(56px + env(safe-area-inset-top)); }
          .main-layout { padding-top: calc(56px + env(safe-area-inset-top)); }
          .theme-toggle { width: 40px; height: 40px; }
          .nav-withdraw, .account-chip { display: none !important; }

          .sidebar { display: none; }
          .content { margin-left: 0; max-width: 100vw; padding: 1.1rem 1rem; padding-bottom: calc(96px + env(safe-area-inset-bottom)); }
          .grid-4, .grid-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
          .grid-2 { grid-template-columns: 1fr; }
          .page-title { font-size: 1.375rem; }
          .page-head { margin-bottom: 1.1rem; }
          .grid-stack { grid-template-columns: 1fr; }
          .hide-m { display: none; }
          .pill { min-height: 36px; padding: 0 .75rem; font-size: .78rem; }
          .card { padding: 1rem; border-radius: 14px; }
          .card-value, .stat-value { font-size: 1.35rem; }
          .card-head { padding: .85rem 1rem; }

          /* Comfortable thumb targets; inputs at 16px so iOS doesn't zoom the page on focus */
          .btn { min-height: 44px; }
          .btn-sm { min-height: 38px; }
          input, select, textarea { font-size: 16px !important; }
          .input { min-height: 46px; padding: .75rem .9rem; }
          .btn:active, .bn-item:active, .sheet-tile:active { transform: scale(.97); }
          .chip, .pct-btn { height: 38px !important; font-size: .8rem !important; }
          .lev-btn { padding: .65rem 0 !important; }
          .tf-row { padding: .5rem .75rem; }
          .tf-btn { height: 36px; padding: 0 .8rem; }
          .seg > button { height: 38px; }

          /* Modals become bottom sheets */
          .modal-overlay { align-items: flex-end; padding: 0; }
          .modal { max-width: 100% !important; border-radius: 22px 22px 0 0; max-height: 92vh; max-height: 92dvh; padding-bottom: env(safe-area-inset-bottom); animation: sheetUp .26s var(--ease); }
          .modal-hd { padding: 1.1rem 1.1rem .9rem; }
          .modal-body { padding: 1.1rem; }
          .modal-footer { padding: .6rem 1.1rem 1.1rem; }

          /* Asset picker rows fit a phone: drop the spread column, tighten the rest */
          .asset-list { max-height: 58vh; }
          .asset-spread { display: none; }
          .asset-price { width: auto; min-width: 84px; }
          .asset-change { width: 66px; }

          .chart-main .chart-box { height: 300px; min-height: 200px; }
          .trade-topbar { padding: .4rem .75rem; gap: .4rem; }
          .trade-bar { padding: .4rem .75rem; gap: .4rem; }
          .trade-bar-left { gap: .35rem; }
          .trade-btn { min-width: 80px; padding: .35rem .5rem; }
          .trade-btn-price { font-size: .8rem; }
          .pos-tabs { padding: 0 .75rem; }
          .pos-tabs > button { padding: 0 .6rem; font-size: .75rem; height: 36px; }

          /* Bottom nav */
          .bottom-nav { display: flex; justify-content: space-around; padding: .35rem 0 calc(.35rem + env(safe-area-inset-bottom)); }
          .bn-item { flex: 1; min-width: 0; min-height: 50px; justify-content: center; background: none; border: none; font-family: inherit; }

          /* Tables turn into cards: label on the left, value on the right */
          .table-wrap { -webkit-overflow-scrolling: touch; }
          table.rt thead { display: none; }
          table.rt, table.rt tbody, table.rt tr, table.rt td { display: block; }
          table.rt tr { margin: .6rem .75rem; padding: .5rem .85rem; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
          table.rt tr:hover td { background: transparent; }
          table.rt td { display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding: .4rem 0 !important; border-bottom: none; text-align: right; }
          table.rt td::before { content: attr(data-label); flex-shrink: 0; font-family: var(--font-sans); letter-spacing: 0; font-size: .72rem; font-weight: 500; color: var(--text3); text-align: left; }
          table.rt td[data-label=""]::before { content: none; }
          table.rt td.rt-action { justify-content: flex-end; padding-top: .55rem !important; }
          table.rt td { flex-wrap: wrap; }
          table.rt .rt-cell { text-align: right; }
          table.rt .rt-edit { flex: 1 1 100%; justify-content: flex-end; }
          table.rt .rt-hide-m { display: none; }
        }

        @media (prefers-reduced-motion: reduce) {
          *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; }
        }
      `}</style>

      {/* Navbar */}
      {!isPublicPage && (
        <nav className="navbar">
          <Link href="/" className="nav-logo" aria-label="Bitway FX Markets home">
            <span className="logo-mark"><Icon name="logo" size={16} strokeWidth={2.4} /></span>
            <span>Bitway FX <span className="brand-accent">Markets</span></span>
          </Link>
          <div className="nav-actions">
            <button className="theme-toggle" onClick={toggleTheme} aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'} title="Toggle theme">
              <Icon name={theme === 'light' ? 'moon' : 'sun'} size={17} />
            </button>
            {walletConnected ? (
              <>
                <Link href="/wallet?tab=withdraw" className="btn btn-secondary btn-sm nav-withdraw">Withdraw</Link>
                <Link href="/wallet?tab=deposit" className="btn btn-primary btn-sm">Deposit</Link>
                <button type="button" className="account-chip" onClick={logout} title="Log out">
                  <span className="avatar">{accountLabel.charAt(0).toUpperCase()}</span>
                  <span className="label">{accountLabel}</span>
                  <Icon name="logout" size={15} />
                </button>
              </>
            ) : (
              <button className="connect-btn" onClick={() => { setAuthMode('signup'); setAuthError(''); setShowAuthModal(true); }}>Sign Up</button>
            )}
          </div>
        </nav>
      )}

      {/* Auth modal */}
      {showAuthModal && (
        <div className="modal-overlay" onClick={() => setShowAuthModal(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="auth-title" onClick={e => e.stopPropagation()}>
            {authLoading && (
              <div style={{ position:'absolute', inset:0, background:'color-mix(in srgb, var(--surface2) 92%, transparent)', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:'1rem', zIndex:10 }}>
                <div className="spinner" />
                <div style={{ fontSize:'.85rem', color:'var(--accent)' }}>{authMode === 'signup' ? 'Creating account...' : authMode === 'forgot' ? 'Sending...' : 'Logging in...'}</div>
              </div>
            )}
            <div className="modal-hd" style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:'1rem' }}>
              <div>
                <div className="modal-title" id="auth-title">{authMode === 'signup' ? 'Create your account' : authMode === 'forgot' ? 'Reset your password' : 'Log in'}</div>
                <div className="modal-sub">{authMode === 'signup' ? 'Sign up to deposit and start trading' : authMode === 'forgot' ? "Enter the email you signed up with and we'll email you a link to choose a new password." : 'Welcome back to Bitway FX Markets'}</div>
              </div>
              <button className="icon-btn" onClick={() => setShowAuthModal(false)} aria-label="Close"><Icon name="close" size={18} /></button>
            </div>
            {authMode === 'forgot' ? (
            <div className="modal-body" style={{ display:'flex', flexDirection:'column', gap:'.85rem' }}>
              <div>
                <label className="input-label" htmlFor="reset-email" style={{ display:'block' }}>Email</label>
                <input id="reset-email" className="input" type="email" autoComplete="email" value={authEmail} onChange={e => setAuthEmail(e.target.value)}
                  placeholder="you@example.com" onKeyDown={e => e.key === 'Enter' && submitForgot()} />
              </div>
              {resetNotice && <div className="alert alert-success" role="status" style={{ marginBottom:0 }}><Icon name="check" size={16} /><div className="alert-body">{resetNotice}</div></div>}
              {authError && <div className="alert alert-danger" role="alert" style={{ marginBottom:0 }}><Icon name="alert" size={16} /><div className="alert-body">{authError}</div></div>}
              <button className="btn btn-primary btn-full" onClick={submitForgot} disabled={authLoading}>
                {resetNotice ? 'Send another link' : 'Send reset link'}
              </button>
              <div style={{ fontSize:'.75rem', color:'var(--text3)', lineHeight:1.55 }}>
                Signed up with a wallet? You don&apos;t have a password: use Continue with EVM Wallet to log in.
              </div>
              <div style={{ textAlign:'center', fontSize:'.8125rem', color:'var(--text2)', paddingBottom:'.25rem' }}>
                Remembered it? <button type="button" className="link-btn" onClick={() => switchAuthMode('login')}>Log in</button>
              </div>
            </div>
            ) : (
            <div className="modal-body" style={{ display:'flex', flexDirection:'column', gap:'.85rem' }}>
              <button onClick={connectEvmWallet} disabled={walletConnecting} className="btn btn-secondary btn-full">
                <Icon name="wallet" size={18} />
                {walletConnecting ? 'Confirm in your wallet...' : 'Continue with EVM Wallet'}
              </button>
              <div style={{ display:'flex', alignItems:'center', gap:'.75rem', color:'var(--text3)', fontSize:'.75rem' }}>
                <div style={{ flex:1, height:1, background:'var(--border)' }} />
                or
                <div style={{ flex:1, height:1, background:'var(--border)' }} />
              </div>
              <div>
                <label className="input-label" htmlFor="auth-email" style={{ display:'block' }}>Email</label>
                <input id="auth-email" className="input" type="email" autoComplete="email" value={authEmail} onChange={e => setAuthEmail(e.target.value)} placeholder="you@example.com" />
              </div>
              <div>
                <div style={{ display:'flex', alignItems:'baseline', justifyContent:'space-between', gap:'.5rem' }}>
                  <label className="input-label" htmlFor="auth-password" style={{ display:'block' }}>Password</label>
                  {authMode === 'login' && (
                    <button type="button" className="link-btn" style={{ fontSize:'.78rem', marginBottom:'.4rem' }} onClick={() => switchAuthMode('forgot')}>Forgot password?</button>
                  )}
                </div>
                <input id="auth-password" className="input" type="password" autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'} value={authPassword} onChange={e => setAuthPassword(e.target.value)}
                  placeholder={authMode === 'signup' ? 'At least 8 characters' : 'Your password'}
                  onKeyDown={e => e.key === 'Enter' && submitAuth()} />
              </div>
              {authError && <div className="alert alert-danger" style={{ marginBottom:0 }}><Icon name="alert" size={16} /><div className="alert-body">{authError}</div></div>}
              <button className="btn btn-primary btn-full" onClick={submitAuth} disabled={authLoading}>
                {authMode === 'signup' ? 'Create account' : 'Log in'}
              </button>
              <div style={{ textAlign:'center', fontSize:'.8125rem', color:'var(--text2)', paddingBottom:'.25rem' }}>
                {authMode === 'signup' ? (
                  <>Already have an account? <button type="button" className="link-btn" onClick={() => switchAuthMode('login')}>Log in</button></>
                ) : (
                  <>New here? <button type="button" className="link-btn" onClick={() => switchAuthMode('signup')}>Create an account</button></>
                )}
              </div>
            </div>
            )}
          </div>
        </div>
      )}

      {/* Main layout */}
      {isPublicPage ? (
        <Component {...pageProps} {...publicPageProps} />
      ) : (
        <div className="main-layout">
          <aside className="sidebar">
            {navItems.map(section => (
              <div className="nav-section" key={section.section}>
                <div className="nav-section-label">{section.section}</div>
                {section.items.map(item => (
                  <Link href={item.href} key={item.href} className={`nav-item ${router.pathname === item.href ? 'active' : ''}`}
                    aria-current={router.pathname === item.href ? 'page' : undefined}>
                    <NavIcon name={item.icon} />
                    {item.label}
                  </Link>
                ))}
              </div>
            ))}
          </aside>
          <main className="content">
            <Component {...pageProps} walletAddress={walletAddress} walletConnected={walletConnected} userEmail={userEmail} onConnect={() => { setAuthMode('signup'); setAuthError(''); setShowAuthModal(true); }} />
          </main>
        </div>
      )}

      {/* Mobile bottom nav */}
      {!isPublicPage && (() => {
        const moreItems = [
          { href:'/history', icon:'history', label:'History' },
          { href:'/referrals', icon:'referrals', label:'Referrals' },
          { href:'/wallet?tab=withdraw', icon:'wallet', label:'Withdraw' },
          { href:'/kyc', icon:'verification', label:'Verification' },
          { href:'/settings', icon:'settings', label:'Settings' },
          { href:'/support', icon:'support', label:'Support' },
        ];
        const moreActive = ['/history','/referrals','/kyc','/settings','/support'].includes(router.pathname);
        return (
          <>
            <nav className="bottom-nav" aria-label="Main">
              {[
                { href:'/dashboard', icon:'dashboard', label:'Dashboard' },
                { href:'/trade', icon:'trade', label:'Trade' },
                { href:'/algobot', icon:'algobot', label:'AlgoBot' },
                { href:'/wallet', icon:'wallet', label:'Wallet' },
              ].map(item => (
                <Link key={item.href} href={item.href} className={`bn-item ${router.pathname === item.href ? 'active' : ''}`}>
                  <span className="bn-icon"><NavIcon name={item.icon} size={20} /></span>
                  {item.label}
                </Link>
              ))}
              <button className={`bn-item ${moreActive || showMore ? 'active' : ''}`} onClick={() => setShowMore(true)} aria-haspopup="dialog" aria-expanded={showMore}>
                <span className="bn-icon">
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none"><circle cx="4.5" cy="10" r="1.6" fill="currentColor"/><circle cx="10" cy="10" r="1.6" fill="currentColor"/><circle cx="15.5" cy="10" r="1.6" fill="currentColor"/></svg>
                </span>
                More
              </button>
            </nav>

            {showMore && (
              <>
                <div className="sheet-overlay" onClick={() => setShowMore(false)} />
                <div className="sheet" role="dialog" aria-label="More">
                  <div className="sheet-grip" />
                  <div className="sheet-grid">
                    {moreItems.map(item => (
                      <Link key={item.label} href={item.href} className={`sheet-tile ${router.pathname === item.href.split('?')[0] && item.label !== 'Withdraw' ? 'active' : ''}`}>
                        <NavIcon name={item.icon} size={22} />
                        {item.label}
                      </Link>
                    ))}
                  </div>
                  {walletConnected ? (
                    <div className="sheet-account">
                      <div style={{ minWidth:0 }}>
                        <div style={{ fontSize:'.72rem', color:'var(--text3)', fontWeight:500 }}>Signed in</div>
                        <div style={{ fontSize:'.875rem', color:'var(--text)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>
                          {accountLabel}
                        </div>
                      </div>
                      <button className="btn btn-danger" onClick={() => { setShowMore(false); logout(); }}>Log out</button>
                    </div>
                  ) : (
                    <div style={{ display:'flex', gap:'.6rem' }}>
                      <button className="btn btn-primary btn-full" onClick={() => { setShowMore(false); setAuthMode('signup'); setAuthError(''); setShowAuthModal(true); }}>Sign up</button>
                      <button className="btn btn-secondary btn-full" onClick={() => { setShowMore(false); setAuthMode('login'); setAuthError(''); setShowAuthModal(true); }}>Log in</button>
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        );
      })()}
    </>
  );
}
