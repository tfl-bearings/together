// SnipeXTrade — customer-facing app (otc). Root Directory: otc on Vercel. Needs MONGODB_URI and other env vars set on this project specifically.
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import Link from 'next/link';

function CursorCanvas() {
  const canvasRef = useRef(null);
  const [enabled, setEnabled] = useState(false);
  // Desktop-only effect: skipped on touch devices (no cursor to follow, and
  // a full-screen animation loop drains phone batteries) and for anyone who
  // has asked their device to reduce motion.
  useEffect(() => {
    const touch = window.matchMedia('(hover: none), (pointer: coarse)').matches;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setEnabled(!touch && !reduced);
  }, []);
  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
    resize();
    window.addEventListener('resize', resize);
    let mx = window.innerWidth / 2, my = window.innerHeight / 2;
    const cursor = { x: mx, y: my }, drops = [], sparks = [];
    const onMove = e => {
      mx = e.clientX || (e.touches?.[0]?.clientX) || mx;
      my = e.clientY || (e.touches?.[0]?.clientY) || my;
      for (let i = 0; i < 2; i++) drops.push({ x: mx, y: my, vx: (Math.random()-.5)*1.2, vy: (Math.random()-.5)*1.2, r: Math.random()*3+1.5, a: 0.8, c: `${Math.floor(Math.random()*50)},${Math.floor(200+Math.random()*55)},${Math.floor(180+Math.random()*75)}` });
      if (Math.random() > 0.6) { const angle = Math.random()*Math.PI*2, speed = Math.random()*2.5+1; sparks.push({ x:mx, y:my, vx:Math.cos(angle)*speed, vy:Math.sin(angle)*speed, a:0.9, c:Math.random()>.5?'0,255,200':'100,220,255' }); }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('touchmove', onMove, { passive: true });
    let raf;
    const draw = () => {
      ctx.clearRect(0,0,canvas.width,canvas.height);
      cursor.x += (mx-cursor.x)*0.15; cursor.y += (my-cursor.y)*0.15;
      for (let i = drops.length-1; i >= 0; i--) {
        const d = drops[i]; d.x+=d.vx; d.y+=d.vy; d.vy+=0.03; d.r*=0.97; d.a-=0.02;
        if (d.a<=0||d.r<0.3) { drops.splice(i,1); continue; }
        const g = ctx.createRadialGradient(d.x,d.y,0,d.x,d.y,d.r*2);
        g.addColorStop(0,`rgba(${d.c},${d.a})`); g.addColorStop(1,`rgba(${d.c},0)`);
        ctx.beginPath(); ctx.arc(d.x,d.y,d.r*2,0,Math.PI*2); ctx.fillStyle=g; ctx.fill();
      }
      for (let i = sparks.length-1; i >= 0; i--) {
        const s = sparks[i]; ctx.beginPath(); ctx.moveTo(s.x,s.y);
        s.x+=s.vx; s.y+=s.vy; s.vx*=0.9; s.vy*=0.9; s.a-=0.035;
        if (s.a<=0) { sparks.splice(i,1); continue; }
        ctx.lineTo(s.x,s.y); ctx.strokeStyle=`rgba(${s.c},${s.a})`; ctx.lineWidth=s.a*1.5; ctx.lineCap='round'; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(cursor.x,cursor.y,5,0,Math.PI*2);
      const cg = ctx.createRadialGradient(cursor.x,cursor.y,0,cursor.x,cursor.y,5);
      cg.addColorStop(0,'rgba(0,255,180,1)'); cg.addColorStop(1,'rgba(0,255,180,0)');
      ctx.fillStyle=cg; ctx.fill();
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); window.removeEventListener('mousemove',onMove); window.removeEventListener('touchmove',onMove); window.removeEventListener('resize',resize); };
  }, [enabled]);
  if (!enabled) return null;
  return <canvas ref={canvasRef} style={{ position:'fixed', top:0, left:0, width:'100%', height:'100%', pointerEvents:'none', zIndex:9999 }} />;
}

const navItems = [
  { section: 'TRADING', items: [
    { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
    { href: '/trade', label: 'Trade', icon: 'trade' },
    { href: '/algobot', label: 'AlgoBot', icon: 'algobot' },
    { href: '/referrals', label: 'Referrals', icon: 'referrals' },
    { href: '/history', label: 'History', icon: 'history' },
  ]},
  { section: 'ACCOUNT', items: [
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
  const [authMode, setAuthMode] = useState('signup'); // 'signup' | 'login'
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [walletConnecting, setWalletConnecting] = useState(false);
  const [maintenance, setMaintenance] = useState(false);
  const [maintenanceMsg, setMaintenanceMsg] = useState('');
  const [theme, setTheme] = useState('dark');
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
      localStorage.setItem('snipex_ref', router.query.ref.toString());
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
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme === 'light' || savedTheme === 'dark') setTheme(savedTheme);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme(t => t === 'dark' ? 'light' : 'dark');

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
        const storedRef = typeof window !== 'undefined' ? localStorage.getItem('snipex_ref') : null;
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

  const isPublicPage = ['/', '/terms', '/privacy', '/risk-disclaimer', '/refund-policy'].includes(router.pathname);

  if (maintenance && !isPublicPage) {
    return (
      <div style={{ minHeight:'100vh', background:'#060810', display:'flex', alignItems:'center', justifyContent:'center', padding:'2rem', fontFamily:'Space Grotesk, sans-serif' }}>
        <div style={{ textAlign:'center', maxWidth:'480px' }}>
          <div style={{ fontSize:'4rem', marginBottom:'1.5rem' }}>⚡</div>
          <div style={{ fontSize:'1.8rem', fontWeight:'800', color:'#fff', marginBottom:'0.75rem' }}>
            SNIPE<span style={{ color:'#00d4ff' }}>X</span><span style={{ color:'#00ffaa' }}>TRADE</span>
          </div>
          <div style={{ background:'rgba(255,170,0,0.08)', border:'1px solid rgba(255,170,0,0.25)', borderRadius:'12px', padding:'1.5rem' }}>
            <div style={{ fontSize:'1.1rem', fontWeight:'700', color:'#ffaa00', marginBottom:'0.5rem' }}>🔧 Under Maintenance</div>
            <div style={{ color:'rgba(255,255,255,0.7)', fontSize:'0.9rem' }}>{maintenanceMsg || "SnipeXTrade is under maintenance. We'll be back shortly."}</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300;400;500;600;700;800&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet" />
      </Head>
      <CursorCanvas />

      <style>{`
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        /* Theme tokens — one tinted ramp per mode. Dark: tinted navy. Light: warm paper, not stark white. */
        :root {
          --bg: #0A0D14; --surface: #10141D; --surface2: #191F2B;
          --border: #242C3B; --border-strong: #333C4F;
          --text: #EDF0F6; --text2: #8A93A6; --text3: #545D70;
          --accent: #00C2A8; --accent-bg: #122A28; --on-accent: #052B25;
          --danger: #FF5470; --danger-bg: #3A1420;
          --font-mono: 'IBM Plex Mono', monospace;
        }
        [data-theme="light"] {
          --bg: #F7F4EE; --surface: #F1EBDC; --surface2: #FFFFFF;
          --border: #E3DBC5; --border-strong: #D2C7AC;
          --text: #241F16; --text2: #726B5B; --text3: #968E7A;
          --accent: #00947D; --accent-bg: #E1F2EE; --on-accent: #FFFFFF;
          --danger: #D93A56; --danger-bg: #FBE6EA;
        }

        html, body { height: 100%; background: var(--bg); color: var(--text); font-family: 'Space Grotesk', sans-serif; transition: background .15s ease, color .15s ease; }
        a { color: inherit; text-decoration: none; }

        /* Navbar */
        .navbar { position: fixed; top: 0; left: 0; right: 0; height: 56px; background: var(--surface); backdrop-filter: blur(12px); border-bottom: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; padding: 0 1.5rem; z-index: 100; }
        .nav-logo { font-weight: 800; font-size: 1rem; letter-spacing: -0.5px; }
        .nav-logo .x { color: var(--accent); }
        .nav-logo .trade { color: var(--accent); }
        .connect-btn { background: var(--accent); color: var(--on-accent); font-weight: 700; font-size: .8rem; padding: .4rem 1rem; border: none; border-radius: 8px; cursor: pointer; font-family: inherit; }
        .wallet-badge { background: var(--accent-bg); border: 1px solid var(--border); border-radius: 8px; padding: .3rem .75rem; font-size: .75rem; color: var(--accent); cursor: pointer; display: flex; align-items: center; gap: .5rem; }
        .theme-toggle { width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; background: var(--surface2); border: 1px solid var(--border); border-radius: 9px; cursor: pointer; margin-right: .6rem; }

        /* Layout */
        .main-layout { display: flex; padding-top: 56px; min-height: 100vh; }
        .sidebar { width: 220px; position: fixed; top: 56px; left: 0; bottom: 0; background: var(--surface); border-right: 1px solid var(--border); padding: 1.5rem 1rem; overflow-y: auto; }
        .nav-section { margin-bottom: 1.5rem; }
        .nav-section-label { font-size: .65rem; font-weight: 700; letter-spacing: 1px; color: var(--text3); padding: 0 .5rem; margin-bottom: .5rem; }
        .nav-item { display: flex; align-items: center; gap: .6rem; padding: .5rem .75rem; border-radius: 8px; font-size: .85rem; color: var(--text2); transition: all .15s; margin-bottom: 2px; cursor: pointer; }
        .nav-item:hover { background: var(--surface2); color: var(--text); }
        .nav-item.active { background: var(--accent-bg); color: var(--accent); border: 1px solid var(--border-strong); }
        .content { margin-left: 220px; flex: 1; padding: 2rem; max-width: calc(100vw - 220px); background: var(--bg); }

        /* Cards */
        .card { background: var(--surface2); border: 1px solid var(--border); border-radius: 12px; padding: 1.25rem; }
        .card-title { font-size: .72rem; font-weight: 600; letter-spacing: .5px; color: var(--text3); text-transform: uppercase; margin-bottom: .4rem; }
        .card-value { font-size: 1.6rem; font-weight: 700; font-family: var(--font-mono); }
        .card-value.green { color: var(--accent); }
        .card-value.red { color: var(--danger); }
        .grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1rem; }
        .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1rem; }
        .grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1rem; }
        .page-title { font-size: 1.4rem; font-weight: 700; }

        /* Buttons */
        .btn { display: inline-flex; align-items: center; gap: .4rem; font-family: inherit; font-weight: 600; font-size: .85rem; padding: .55rem 1.1rem; border-radius: 8px; border: none; cursor: pointer; transition: all .15s; }
        .btn-primary { background: var(--accent); color: var(--on-accent); }
        .btn-primary:hover { opacity: .88; }
        .btn-secondary { background: var(--surface2); color: var(--text); border: 1px solid var(--border-strong); }
        .btn-secondary:hover { background: var(--surface); }
        .btn-danger { background: var(--danger-bg); color: var(--danger); border: 1px solid var(--border-strong); }
        .btn-buy { background: var(--accent-bg); color: var(--accent); border: 1px solid var(--border-strong); font-weight: 700; }
        .btn-buy:hover { opacity: .85; }
        .btn-sell { background: var(--danger-bg); color: var(--danger); border: 1px solid var(--border-strong); font-weight: 700; }
        .btn-sell:hover { opacity: .85; }
        .btn:disabled { opacity: .4; cursor: not-allowed; }
        .btn-full { width: 100%; justify-content: center; padding: .75rem; }

        /* Badges */
        .badge { display: inline-block; font-size: .7rem; font-weight: 700; padding: .15rem .5rem; border-radius: 4px; letter-spacing: .3px; font-family: var(--font-mono); }
        .badge-green { background: var(--accent-bg); color: var(--accent); }
        .badge-red { background: var(--danger-bg); color: var(--danger); }
        .badge-blue { background: var(--accent-bg); color: var(--accent); }
        .badge-yellow { background: rgba(255,170,0,0.12); color: #ffaa00; }

        /* Table */
        .table-wrap { overflow-x: auto; }
        table { width: 100%; border-collapse: collapse; font-size: .82rem; }
        th { text-align: left; padding: .6rem .75rem; font-size: .68rem; font-weight: 700; letter-spacing: .5px; color: var(--text3); text-transform: uppercase; border-bottom: 1px solid var(--border); }
        td { padding: .7rem .75rem; border-bottom: 1px solid var(--border); }
        tr:last-child td { border-bottom: none; }
        tr:hover td { background: var(--surface); }

        /* Inputs */
        .input { background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: .65rem .9rem; color: var(--text); font-family: inherit; font-size: .9rem; width: 100%; outline: none; transition: border .15s; }
        .input:focus { border-color: var(--accent); }
        .input-label { font-size: .75rem; color: var(--text2); margin-bottom: .35rem; font-weight: 600; }

        /* Modal */
        .modal-overlay { position: fixed; inset: 0; background: rgba(4,6,10,0.65); backdrop-filter: blur(6px); z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 1rem; }
        .modal { background: var(--surface2); border: 1px solid var(--border); border-radius: 16px; width: 100%; max-width: 480px; overflow: hidden; }
        .modal-hd { padding: 1.3rem 1.5rem 1rem; border-bottom: 1px solid var(--border); }
        .modal-title { font-weight: 700; font-size: 1.05rem; }
        .modal-sub { color: var(--text2); font-size: .82rem; margin-top: .2rem; }
        .modal-body { padding: 1.3rem 1.5rem; }
        .modal-footer { padding: .75rem 1.5rem 1.2rem; display: flex; justify-content: flex-end; gap: .75rem; }

        /* Bottom nav (mobile) */
        .bottom-nav { display: none; position: fixed; bottom: 0; left: 0; right: 0; background: var(--surface); border-top: 1px solid var(--border); padding: .4rem 0 .5rem; z-index: 100; }
        .bn-item { display: flex; flex-direction: column; align-items: center; gap: .15rem; font-size: .58rem; color: var(--text2); padding: .2rem .5rem; min-width: 48px; cursor: pointer; }
        .bn-item.active { color: var(--accent); }
        .bn-icon { font-size: 1.1rem; }

        /* Misc */
        .empty-state { padding: 2rem; text-align: center; color: var(--text3); font-size: .85rem; }
        .divider { height: 1px; background: var(--border); margin: 1rem 0; }
        .green { color: var(--accent); }
        .red { color: var(--danger); }
        .muted { color: var(--text2); }
        .mono { font-family: var(--font-mono); }

        /* ---------- Trade page layout (classes so phones can restack it) ---------- */
        .trade-grid { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 1.5rem; align-items: start; }
        .trade-ticket { position: sticky; top: 80px; }
        .chart-box { height: 328px; width: 100%; }
        .tf-row { display: flex; gap: .35rem; padding: .6rem .9rem; border-bottom: 1px solid var(--border); overflow-x: auto; scrollbar-width: none; }
        .tf-row::-webkit-scrollbar { display: none; }
        .tf-row button { flex-shrink: 0; }
        .asset-list { max-height: 400px; overflow-y: auto; }
        .asset-price { width: 110px; text-align: right; }
        .asset-change { width: 80px; text-align: right; }
        .asset-spread { width: 60px; text-align: right; }

        /* ---------- "More" sheet (phones) ---------- */
        .sheet-overlay { position: fixed; inset: 0; background: rgba(4,6,10,0.6); backdrop-filter: blur(4px); z-index: 1100; }
        .sheet { position: fixed; left: 0; right: 0; bottom: 0; z-index: 1101; background: var(--surface2); border-top: 1px solid var(--border-strong); border-radius: 18px 18px 0 0; padding: .6rem 1rem calc(1rem + env(safe-area-inset-bottom)); animation: sheetUp .2s ease-out; max-height: 85vh; max-height: 85dvh; overflow-y: auto; }
        .sheet-grip { width: 38px; height: 4px; border-radius: 2px; background: var(--border-strong); margin: 0 auto .9rem; }
        .sheet-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: .6rem; margin-bottom: 1rem; }
        .sheet-tile { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .4rem; min-height: 78px; padding: .6rem .3rem; border-radius: 12px; background: var(--surface); border: 1px solid var(--border); color: var(--text2); font-size: .74rem; font-weight: 600; text-align: center; }
        .sheet-tile.active { color: var(--accent); border-color: var(--border-strong); background: var(--accent-bg); }
        @keyframes sheetUp { from { transform: translateY(100%); } to { transform: none; } }

        /* ---------- Tablet and below: trade layout stacks ---------- */
        @media (max-width: 1024px) {
          .trade-grid { grid-template-columns: minmax(0, 1fr); gap: 1rem; }
          .trade-ticket { position: static; }
        }

        /* ---------- Phones ---------- */
        @media (max-width: 768px) {
          html, body { -webkit-tap-highlight-color: transparent; -webkit-text-size-adjust: 100%; }
          body { overflow-x: hidden; }

          /* Top bar: keep logo, theme, Deposit. Withdraw + account live in the More sheet. */
          .navbar { padding: env(safe-area-inset-top) .9rem 0; height: calc(56px + env(safe-area-inset-top)); }
          .main-layout { padding-top: calc(56px + env(safe-area-inset-top)); }
          .theme-toggle { width: 38px; height: 38px; margin-right: .5rem; }
          .nav-withdraw, .wallet-badge { display: none !important; }

          .sidebar { display: none; }
          .content { margin-left: 0; max-width: 100vw; padding: 1rem; padding-bottom: calc(92px + env(safe-area-inset-bottom)); }
          .grid-4, .grid-3 { grid-template-columns: repeat(2, 1fr); gap: .75rem; }
          .grid-2 { grid-template-columns: 1fr; }
          .page-title { font-size: 1.25rem; }
          .card { padding: 1rem; }
          .card-value { font-size: 1.3rem; }

          /* Comfortable thumb targets; inputs at 16px so iOS doesn't zoom the page on focus */
          .btn { min-height: 44px; }
          input, select, textarea { font-size: 16px !important; }
          .input { padding: .75rem .9rem; }
          .btn:active, .bn-item:active, .sheet-tile:active { transform: scale(.97); }
          .pct-btn { padding: .6rem 0 !important; font-size: .8rem !important; }
          .lev-btn { padding: .65rem 0 !important; }
          .tf-row { padding: .5rem .75rem; }
          .tf-row button { padding: .45rem .8rem !important; min-height: 36px; }

          /* Modals become bottom sheets */
          .modal-overlay { align-items: flex-end; padding: 0; }
          .modal { position: relative; max-width: 100% !important; border-radius: 18px 18px 0 0; max-height: 92vh; max-height: 92dvh; overflow-y: auto; padding-bottom: env(safe-area-inset-bottom); }
          .modal-hd { padding: 1.1rem 1.1rem .9rem; }
          .modal-body { padding: 1.1rem; }
          .modal-footer { padding: .6rem 1.1rem 1.1rem; }

          /* Asset picker rows fit a phone: drop the spread column, tighten the rest */
          .asset-list { max-height: 58vh; }
          .asset-spread { display: none; }
          .asset-price { width: auto; min-width: 84px; }
          .asset-change { width: 66px; }

          /* Chart is a bit shorter so the ticket is closer under the thumb */
          .chart-box { height: 280px; }

          /* Bottom nav */
          .bottom-nav { display: flex; justify-content: space-around; padding: .35rem 0 calc(.35rem + env(safe-area-inset-bottom)); }
          .bn-item { flex: 1; min-width: 0; min-height: 48px; justify-content: center; font-size: .62rem; background: none; border: none; font-family: inherit; }

          /* Tables turn into cards: label on the left, value on the right */
          .table-wrap { -webkit-overflow-scrolling: touch; }
          table.rt thead { display: none; }
          table.rt, table.rt tbody, table.rt tr, table.rt td { display: block; }
          table.rt tr { margin: .6rem .75rem; padding: .5rem .85rem; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
          table.rt tr:hover td { background: transparent; }
          table.rt td { display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding: .4rem 0; border-bottom: none; text-align: right; }
          table.rt td::before { content: attr(data-label); flex-shrink: 0; font-size: .66rem; font-weight: 700; letter-spacing: .4px; text-transform: uppercase; color: var(--text3); text-align: left; }
          table.rt td[data-label=""]::before { content: none; }
          table.rt td.rt-action { justify-content: flex-end; padding-top: .55rem; }
          table.rt td { flex-wrap: wrap; }
          table.rt .rt-cell { text-align: right; }
          table.rt .rt-edit { flex: 1 1 100%; justify-content: flex-end; }
          table.rt .rt-hide-m { display: none; }
        }

        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes pulse { 0%,100% { opacity:1; } 50% { opacity:.4; } }
        .spinner { width: 20px; height: 20px; border: 2px solid var(--border); border-top-color: var(--accent); border-radius: 50%; animation: spin .8s linear infinite; }
      `}</style>

      {/* Navbar */}
      {!isPublicPage && (
        <nav className="navbar">
          <Link href="/" className="nav-logo">
            SNIPE<span className="x">X</span><span className="trade">TRADE</span>
          </Link>
          <div style={{ display:'flex', alignItems:'center' }}>
            <button className="theme-toggle" onClick={toggleTheme} aria-label="Toggle light and dark theme" title="Toggle theme">
              {theme === 'dark' ? (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M8 1.7C5.4 1.7 3.4 3.7 3.4 6.1C3.4 7.7 4.2 8.9 5.4 9.8C5.9 10.1 6.1 10.5 6.1 11V11.5H9.9V11C9.9 10.5 10.1 10.1 10.6 9.8C11.8 8.9 12.6 7.7 12.6 6.1C12.6 3.7 10.6 1.7 8 1.7Z" stroke="rgba(255,255,255,0.6)" strokeWidth="1.3"/><path d="M6.4 13.3H9.6" stroke="rgba(255,255,255,0.6)" strokeWidth="1.3" strokeLinecap="round"/></svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M8 1.7C5.4 1.7 3.4 3.7 3.4 6.1C3.4 7.7 4.2 8.9 5.4 9.8C5.9 10.1 6.1 10.5 6.1 11V11.5H9.9V11C9.9 10.5 10.1 10.1 10.6 9.8C11.8 8.9 12.6 7.7 12.6 6.1C12.6 3.7 10.6 1.7 8 1.7Z" stroke="#7A5C15" strokeWidth="1.3" fill="#FBE9B8"/><path d="M6.4 13.3H9.6" stroke="#7A5C15" strokeWidth="1.3" strokeLinecap="round"/></svg>
              )}
            </button>
            {walletConnected ? (
              <>
                <Link href="/wallet?tab=withdraw" className="btn btn-secondary nav-withdraw" style={{ fontSize:'.8rem', padding:'.4rem .9rem', marginRight:'.5rem' }}>Withdraw</Link>
                <Link href="/wallet?tab=deposit" className="btn btn-primary" style={{ fontSize:'.8rem', padding:'.4rem .9rem', marginRight:'.75rem' }}>Deposit</Link>
                <div className="wallet-badge" onClick={logout} title="Click to log out">
                  <div style={{ width:7, height:7, borderRadius:'50%', background:'var(--accent)' }} />
                  {userEmail || (userEvmAddress ? `${userEvmAddress.slice(0,6)}...${userEvmAddress.slice(-4)}` : 'Account')}
                </div>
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
          <div className="modal" onClick={e => e.stopPropagation()}>
            {authLoading && (
              <div style={{ position:'absolute', inset:0, background:'rgba(6,8,16,0.9)', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:'1rem', borderRadius:16, zIndex:10 }}>
                <div className="spinner" />
                <div style={{ fontSize:'.85rem', color:'var(--accent)' }}>{authMode === 'signup' ? 'Creating account...' : 'Logging in...'}</div>
              </div>
            )}
            <div className="modal-hd">
              <div className="modal-title">{authMode === 'signup' ? 'Create your account' : 'Log in'}</div>
              <div className="modal-sub">{authMode === 'signup' ? 'Sign up to deposit and start trading' : 'Welcome back to SnipeXTrade'}</div>
            </div>
            <div className="modal-body" style={{ display:'flex', flexDirection:'column', gap:'.85rem' }}>
              <button onClick={connectEvmWallet} disabled={walletConnecting} className="btn btn-secondary btn-full" style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:'.6rem' }}>
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M2 5.5L9 9.5L16 5.5" stroke="currentColor" strokeWidth="1.4"/><rect x="2" y="4" width="14" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.4"/></svg>
                {walletConnecting ? 'Confirm in your wallet...' : 'Continue with EVM Wallet'}
              </button>
              <div style={{ display:'flex', alignItems:'center', gap:'.75rem', color:'var(--text3)', fontSize:'.75rem' }}>
                <div style={{ flex:1, height:1, background:'var(--border)' }} />
                or
                <div style={{ flex:1, height:1, background:'var(--border)' }} />
              </div>
              <div>
                <div className="input-label">Email</div>
                <input className="input" type="email" value={authEmail} onChange={e => setAuthEmail(e.target.value)} placeholder="you@example.com" />
              </div>
              <div>
                <div className="input-label">Password</div>
                <input className="input" type="password" value={authPassword} onChange={e => setAuthPassword(e.target.value)}
                  placeholder={authMode === 'signup' ? 'At least 8 characters' : 'Your password'}
                  onKeyDown={e => e.key === 'Enter' && submitAuth()} />
              </div>
              {authError && <div style={{ color:'var(--danger)', fontSize:'.8rem' }}>⚠ {authError}</div>}
              <button className="btn btn-primary btn-full" onClick={submitAuth} disabled={authLoading}>
                {authMode === 'signup' ? 'Create account' : 'Log in'}
              </button>
              <div style={{ textAlign:'center', fontSize:'.8rem', color:'var(--text2)' }}>
                {authMode === 'signup' ? (
                  <>Already have an account? <a onClick={() => { setAuthMode('login'); setAuthError(''); }} style={{ color:'var(--accent)', cursor:'pointer' }}>Log in</a></>
                ) : (
                  <>New here? <a onClick={() => { setAuthMode('signup'); setAuthError(''); }} style={{ color:'var(--accent)', cursor:'pointer' }}>Create an account</a></>
                )}
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowAuthModal(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Main layout */}
      {isPublicPage ? (
        <Component {...pageProps} />
      ) : (
        <div className="main-layout">
          <aside className="sidebar">
            {navItems.map(section => (
              <div className="nav-section" key={section.section}>
                <div className="nav-section-label">{section.section}</div>
                {section.items.map(item => (
                  <Link href={item.href} key={item.href} className={`nav-item ${router.pathname === item.href ? 'active' : ''}`}>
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
                    <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'.75rem', padding:'.85rem 1rem', background:'var(--surface)', border:'1px solid var(--border)', borderRadius:12 }}>
                      <div style={{ minWidth:0 }}>
                        <div style={{ fontSize:'.68rem', color:'var(--text3)', fontWeight:700, letterSpacing:'.4px', textTransform:'uppercase' }}>Signed in</div>
                        <div style={{ fontSize:'.85rem', color:'var(--text)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>
                          {userEmail || (userEvmAddress ? `${userEvmAddress.slice(0,6)}...${userEvmAddress.slice(-4)}` : 'Account')}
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
