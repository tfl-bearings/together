import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import Link from 'next/link';

const NAV = [
  { href: '/',            icon: '📊', label: 'Overview' },
  { href: '/liquidity',   icon: '💧', label: 'Liquidity' },
  { href: '/users',       icon: '👥', label: 'Users' },
  { href: '/trades',      icon: '⚡', label: 'Trades' },
  { href: '/risk-controls', icon: '🚨', label: 'Risk Controls' },
  { href: '/withdrawals', icon: '💸', label: 'Withdrawals' },
  { href: '/kyc',         icon: '🪪', label: 'KYC Review' },
  { href: '/deposits',    icon: '💰', label: 'Deposits' },
  { href: '/deposit-addresses', icon: '🏦', label: 'Deposit Addresses' },
  { href: '/support',     icon: '💬', label: 'Support' },
  { href: '/settings',    icon: '⚙️', label: 'Settings' },
  { href: '/logs',        icon: '📋', label: 'Logs' },
  { href: '/security',    icon: '🔐', label: 'Security' },
  { href: '/backtest',    icon: '🧪', label: 'AlgoBot Backtest' },
  { href: '/revenue',     icon: '💰', label: 'Revenue' },
  { href: '/referral-applications', icon: '🤝', label: 'Referral Applications' },
  { href: '/bot-claims',  icon: '🎟️', label: 'Free Month Claims' },
];

export default function App({ Component, pageProps }) {
  const router = useRouter();
  const [admin, setAdmin] = useState(null);
  const [checking, setChecking] = useState(true);
  const [navOpen, setNavOpen] = useState(false); // phone drawer

  // Close the drawer on navigation, and stop the page scrolling behind it.
  useEffect(() => { setNavOpen(false); }, [router.asPath]);
  useEffect(() => {
    document.body.style.overflow = navOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [navOpen]);

  const isLoginPage = router.pathname === '/login';

  useEffect(() => {
    if (isLoginPage) { setChecking(false); return; }
    // Check session. Anything but a good answer (401, or a server error) goes
    // to the login page, rather than leaving an empty dashboard on screen.
    fetch('/api/overview').then(r => {
      if (!r.ok) { router.replace('/login'); }
      else { const email = localStorage.getItem('admin_email'); setAdmin({ email }); }
    }).catch(() => router.replace('/login')).finally(() => setChecking(false));
  }, [router.pathname]);

  // Sidebar "needs attention" badges: how many items are waiting in each section.
  // Refetched on every navigation (so a badge clears right after you handle that
  // tab) and on a 30s poll (so new arrivals show up while you sit on a page).
  const [counts, setCounts] = useState({});
  useEffect(() => {
    if (isLoginPage) return undefined;
    let alive = true;
    const load = () => fetch('/api/pending-counts')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (alive && d?.counts) setCounts(d.counts); })
      .catch(() => {});
    load();
    const iv = setInterval(load, 30000);
    return () => { alive = false; clearInterval(iv); };
  }, [router.asPath, isLoginPage]);
  const totalPending = Object.values(counts).reduce((a, b) => a + (b || 0), 0);

  const logout = async () => {
    await fetch('/api/logout', { method: 'POST' });
    localStorage.removeItem('admin_email');
    router.replace('/login');
  };

  if (isLoginPage) return (
    <>
      <GlobalStyles />
      <Component {...pageProps} />
    </>
  );

  if (checking) return (
    <>
      <GlobalStyles />
      <div style={{ minHeight:'100vh', display:'flex', alignItems:'center', justifyContent:'center', background:'#06091a' }}>
        <div className="spinner" />
      </div>
    </>
  );

  return (
    <>
      <Head>
        <title>Bitway FX Markets Admin</title>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </Head>
      <GlobalStyles />

      <div style={{ display:'flex', minHeight:'100vh', background:'#06091a' }}>
        {/* Phone top bar (hidden on desktop) */}
        <div className="adm-topbar">
          <button onClick={() => setNavOpen(true)} aria-label={totalPending > 0 ? `Open menu, ${totalPending} items need attention` : 'Open menu'} aria-expanded={navOpen}
            style={{ position:'relative', width:40, height:40, display:'flex', alignItems:'center', justifyContent:'center', background:'rgba(255,255,255,0.06)', border:'1px solid rgba(255,255,255,0.1)', borderRadius:9, color:'#fff', cursor:'pointer' }}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M2.5 5H15.5M2.5 9H15.5M2.5 13H15.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/></svg>
            {totalPending > 0 && <span className="nav-badge" style={{ position:'absolute', top:-5, right:-5 }}>{totalPending > 99 ? '99+' : totalPending}</span>}
          </button>
          <div style={{ fontWeight:800, fontSize:'.95rem', letterSpacing:'-0.5px' }}>
            Bitway FX <span style={{ color:'#00D4AA' }}>Markets</span>
            <span style={{ marginLeft:'.5rem', fontSize:'.62rem', color:'rgba(255,255,255,0.35)', fontWeight:600, letterSpacing:'1px' }}>ADMIN</span>
          </div>
        </div>
        {navOpen && <div className="adm-overlay" onClick={() => setNavOpen(false)} />}

        {/* Sidebar */}
        <aside className={`adm-aside ${navOpen ? 'open' : ''}`}>
          {/* Logo */}
          <div style={{ padding:'1.25rem 1rem', borderBottom:'1px solid rgba(255,255,255,0.06)' }}>
            <div style={{ fontWeight:800, fontSize:'.95rem', letterSpacing:'-0.5px' }}>
              Bitway FX <span style={{ color:'#00D4AA' }}>Markets</span>
            </div>
            <div style={{ fontSize:'.65rem', color:'rgba(255,255,255,0.3)', marginTop:'.15rem', fontWeight:600, letterSpacing:'1px' }}>ADMIN PANEL</div>
          </div>

          {/* Nav */}
          <nav style={{ flex:1, padding:'1rem .75rem', overflowY:'auto' }}>
            {NAV.map(item => {
              const n = counts[item.href] || 0;
              return (
                <Link key={item.href} href={item.href}
                  style={{ display:'flex', alignItems:'center', gap:'.65rem', padding:'.5rem .75rem', borderRadius:8, marginBottom:2, fontSize:'.84rem', fontWeight:500, textDecoration:'none',
                    background: router.pathname === item.href ? 'rgba(0,212,170,0.08)' : 'transparent',
                    color: router.pathname === item.href ? '#00D4AA' : 'rgba(255,255,255,0.5)',
                    border: router.pathname === item.href ? '1px solid rgba(0,212,170,0.15)' : '1px solid transparent',
                    transition:'all .15s' }}>
                  <span style={{ fontSize:'1rem' }}>{item.icon}</span>
                  <span style={{ flex:1, minWidth:0 }}>{item.label}</span>
                  {n > 0 && <span className="nav-badge" title={`${n} waiting`}>{n > 99 ? '99+' : n}</span>}
                </Link>
              );
            })}
          </nav>

          {/* Admin info */}
          <div style={{ padding:'.85rem 1rem', borderTop:'1px solid rgba(255,255,255,0.06)' }}>
            <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.35)', marginBottom:'.4rem', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
              {admin?.email || 'Admin'}
            </div>
            <button onClick={logout} style={{ width:'100%', padding:'.4rem', background:'rgba(255,80,80,0.08)', border:'1px solid rgba(255,80,80,0.2)', borderRadius:7, color:'#ff5050', fontSize:'.75rem', fontWeight:600, cursor:'pointer', fontFamily:'inherit' }}>
              Sign Out
            </button>
          </div>
        </aside>

        {/* Main content */}
        <main className="adm-main">
          <Component {...pageProps} />
        </main>
      </div>
    </>
  );
}

function GlobalStyles() {
  return (
    <style global jsx>{`
      *, *::before, *::after { box-sizing:border-box; margin:0; padding:0; }
      html, body { background:#06091a; color:#fff; font-family:'Space Grotesk',sans-serif; }
      a { color:inherit; text-decoration:none; }
      @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700;800&display=swap');

      .card { background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.07); border-radius:12px; padding:1.25rem; }
      .page-title { font-size:1.3rem; font-weight:700; margin-bottom:1.5rem; }
      .grid-4 { display:grid; grid-template-columns:repeat(4,1fr); gap:1rem; margin-bottom:1.5rem; }
      .grid-3 { display:grid; grid-template-columns:repeat(3,1fr); gap:1rem; margin-bottom:1.5rem; }
      .grid-2 { display:grid; grid-template-columns:repeat(2,1fr); gap:1rem; margin-bottom:1.5rem; }
      .stat-label { font-size:.68rem; font-weight:700; letter-spacing:.5px; color:rgba(255,255,255,0.3); text-transform:uppercase; margin-bottom:.3rem; }
      .stat-value { font-size:1.6rem; font-weight:700; }

      .btn { display:inline-flex; align-items:center; gap:.35rem; font-family:inherit; font-weight:600; font-size:.8rem; padding:.45rem .9rem; border-radius:7px; border:none; cursor:pointer; transition:all .15s; white-space:nowrap; }
      .btn-primary { background:linear-gradient(135deg,#00C8E6,#00D4AA); color:#000; }
      .btn-secondary { background:rgba(255,255,255,0.06); color:rgba(255,255,255,0.8); border:1px solid rgba(255,255,255,0.1); }
      .btn-danger { background:rgba(255,80,80,0.1); color:#ff5050; border:1px solid rgba(255,80,80,0.25); }
      .btn-success { background:rgba(0,212,170,0.1); color:#00D4AA; border:1px solid rgba(0,212,170,0.25); }
      .btn-warning { background:rgba(255,170,0,0.1); color:#ffaa00; border:1px solid rgba(255,170,0,0.25); }
      .btn:disabled { opacity:.4; cursor:not-allowed; }
      .btn-sm { font-size:.72rem; padding:.3rem .65rem; }

      .badge { display:inline-block; font-size:.68rem; font-weight:700; padding:.15rem .45rem; border-radius:4px; }
      .badge-green { background:rgba(0,212,170,0.12); color:#00D4AA; }
      .badge-red { background:rgba(255,80,80,0.12); color:#ff5050; }
      .badge-blue { background:rgba(0,212,255,0.12); color:#00C8E6; }
      .badge-yellow { background:rgba(255,170,0,0.12); color:#ffaa00; }
      .badge-gray { background:rgba(255,255,255,0.08); color:rgba(255,255,255,0.5); }

      /* Sidebar "needs attention" count — like an unread-message badge */
      .nav-badge { flex-shrink:0; min-width:18px; height:18px; padding:0 5px; display:inline-flex; align-items:center; justify-content:center;
        background:#ff4d4d; color:#fff; font-size:.66rem; font-weight:700; line-height:1; border-radius:9px; font-family:'Space Grotesk',sans-serif; }

      table { width:100%; border-collapse:collapse; font-size:.82rem; }
      th { text-align:left; padding:.55rem .75rem; font-size:.65rem; font-weight:700; letter-spacing:.5px; color:rgba(255,255,255,0.3); text-transform:uppercase; border-bottom:1px solid rgba(255,255,255,0.06); white-space:nowrap; }
      td { padding:.65rem .75rem; border-bottom:1px solid rgba(255,255,255,0.04); vertical-align:middle; }
      tr:last-child td { border-bottom:none; }
      tr:hover td { background:rgba(255,255,255,0.015); }
      .table-wrap { overflow-x:auto; }

      .input { background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.1); border-radius:8px; padding:.55rem .85rem; color:#fff; font-family:inherit; font-size:.85rem; outline:none; transition:border .15s; }
      .input:focus { border-color:rgba(0,212,170,0.4); }
      .input-label { font-size:.72rem; color:rgba(255,255,255,0.4); margin-bottom:.3rem; font-weight:600; }

      .modal-overlay { position:fixed; inset:0; background:rgba(0,0,0,0.85); backdrop-filter:blur(6px); z-index:1000; display:flex; align-items:center; justify-content:center; padding:1rem; }
      .modal { background:#0d0f1a; border:1px solid rgba(255,255,255,0.12); border-radius:14px; width:100%; max-width:500px; }
      .modal-hd { padding:1.2rem 1.4rem; border-bottom:1px solid rgba(255,255,255,0.07); font-weight:700; }
      .modal-body { padding:1.2rem 1.4rem; }
      .modal-footer { padding:.75rem 1.4rem 1.2rem; display:flex; justify-content:flex-end; gap:.6rem; }

      .empty-state { padding:2.5rem; text-align:center; color:rgba(255,255,255,0.3); font-size:.85rem; }
      .green { color:#00D4AA; }
      .red { color:#ff5050; }
      .muted { color:rgba(255,255,255,0.4); }
      .mono { font-family:monospace; }

      @keyframes spin { to { transform:rotate(360deg); } }
      .spinner { width:20px; height:20px; border:2px solid rgba(255,255,255,0.1); border-top-color:#00D4AA; border-radius:50%; animation:spin .7s linear infinite; display:inline-block; }

      /* App shell */
      .adm-aside { width:220px; position:fixed; top:0; left:0; bottom:0; background:rgba(255,255,255,0.02); border-right:1px solid rgba(255,255,255,0.06); display:flex; flex-direction:column; z-index:50; }
      .adm-main { margin-left:220px; flex:1; padding:2rem; min-width:0; }
      .adm-topbar, .adm-overlay { display:none; }

      /* List + detail split (Users, Support) */
      .md-split { display:grid; grid-template-columns:minmax(0,1fr) 340px; gap:1.5rem; align-items:start; }
      .md-split-lg { grid-template-columns:minmax(0,1fr) 380px; }

      /* Overview grids (classes, so phones can restack them) */
      .ov-stats { display:grid; grid-template-columns:repeat(5,1fr); gap:.75rem; margin-bottom:1rem; }
      .ov-split { display:grid; grid-template-columns:1.4fr 1fr; gap:.75rem; margin-bottom:1.2rem; }

      @media (max-width:900px) {
        .grid-4 { grid-template-columns:repeat(2,1fr); }
        .grid-3 { grid-template-columns:repeat(2,1fr); }
        .grid-2 { grid-template-columns:1fr; }
        .ov-stats { grid-template-columns:repeat(2,1fr); }
        .ov-stats > :last-child:nth-child(odd) { grid-column:1 / -1; }
        .ov-split { grid-template-columns:1fr; }
        .md-split, .md-split-lg { grid-template-columns:minmax(0,1fr); gap:1rem; }

        /* Sidebar becomes a slide-in drawer under a slim top bar */
        .adm-topbar { display:flex; position:fixed; top:0; left:0; right:0; height:calc(56px + env(safe-area-inset-top)); padding:env(safe-area-inset-top) .9rem 0; align-items:center; gap:.75rem; background:#0B0E17; border-bottom:1px solid rgba(255,255,255,0.06); z-index:60; }
        .adm-aside { transform:translateX(-100%); transition:transform .2s ease; background:#0B0E17; width:270px; max-width:85vw; z-index:80; padding-top:env(safe-area-inset-top); }
        .adm-aside.open { transform:none; }
        .adm-overlay { display:block; position:fixed; inset:0; background:rgba(0,0,0,0.6); z-index:70; }
        .adm-main { margin-left:0; padding:1rem; padding-top:calc(72px + env(safe-area-inset-top)); padding-bottom:calc(1.5rem + env(safe-area-inset-bottom)); }

        .page-title { font-size:1.15rem; margin-bottom:1rem; }
        .stat-value { font-size:1.3rem; }
        .btn { min-height:40px; }
        .btn-sm { min-height:36px; }
        input, select, textarea { font-size:16px !important; }
        .table-wrap { -webkit-overflow-scrolling:touch; }
        .modal-overlay { align-items:flex-end; padding:0; }
        .modal { max-width:100%; border-radius:16px 16px 0 0; max-height:92vh; max-height:92dvh; overflow-y:auto; }
      }
    `}</style>
  );
}
