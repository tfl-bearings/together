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
];

export default function App({ Component, pageProps }) {
  const router = useRouter();
  const [admin, setAdmin] = useState(null);
  const [checking, setChecking] = useState(true);

  const isLoginPage = router.pathname === '/login';

  useEffect(() => {
    if (isLoginPage) { setChecking(false); return; }
    // Check session
    fetch('/api/overview').then(r => {
      if (r.status === 401) { router.replace('/login'); }
      else { const email = localStorage.getItem('admin_email'); setAdmin({ email }); }
    }).catch(() => router.replace('/login')).finally(() => setChecking(false));
  }, [router.pathname]);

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
      <div style={{ minHeight:'100vh', display:'flex', alignItems:'center', justifyContent:'center', background:'#060810' }}>
        <div className="spinner" />
      </div>
    </>
  );

  return (
    <>
      <Head><title>SnipeXTrade Admin</title></Head>
      <GlobalStyles />

      <div style={{ display:'flex', minHeight:'100vh', background:'#060810' }}>
        {/* Sidebar */}
        <aside style={{ width:220, position:'fixed', top:0, left:0, bottom:0, background:'rgba(255,255,255,0.02)', borderRight:'1px solid rgba(255,255,255,0.06)', display:'flex', flexDirection:'column', zIndex:50 }}>
          {/* Logo */}
          <div style={{ padding:'1.25rem 1rem', borderBottom:'1px solid rgba(255,255,255,0.06)' }}>
            <div style={{ fontWeight:800, fontSize:'.95rem', letterSpacing:'-0.5px' }}>
              SNIPE<span style={{ color:'#00d4ff' }}>X</span><span style={{ color:'#00ffaa' }}>TRADE</span>
            </div>
            <div style={{ fontSize:'.65rem', color:'rgba(255,255,255,0.3)', marginTop:'.15rem', fontWeight:600, letterSpacing:'1px' }}>ADMIN PANEL</div>
          </div>

          {/* Nav */}
          <nav style={{ flex:1, padding:'1rem .75rem', overflowY:'auto' }}>
            {NAV.map(item => (
              <Link key={item.href} href={item.href}
                style={{ display:'flex', alignItems:'center', gap:'.65rem', padding:'.5rem .75rem', borderRadius:8, marginBottom:2, fontSize:'.84rem', fontWeight:500, textDecoration:'none',
                  background: router.pathname === item.href ? 'rgba(0,255,170,0.08)' : 'transparent',
                  color: router.pathname === item.href ? '#00ffaa' : 'rgba(255,255,255,0.5)',
                  border: router.pathname === item.href ? '1px solid rgba(0,255,170,0.15)' : '1px solid transparent',
                  transition:'all .15s' }}>
                <span style={{ fontSize:'1rem' }}>{item.icon}</span>
                {item.label}
              </Link>
            ))}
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
        <main style={{ marginLeft:220, flex:1, padding:'2rem', minWidth:0 }}>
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
      html, body { background:#060810; color:#fff; font-family:'Space Grotesk',sans-serif; }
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
      .btn-primary { background:linear-gradient(135deg,#00d4ff,#00ffaa); color:#000; }
      .btn-secondary { background:rgba(255,255,255,0.06); color:rgba(255,255,255,0.8); border:1px solid rgba(255,255,255,0.1); }
      .btn-danger { background:rgba(255,80,80,0.1); color:#ff5050; border:1px solid rgba(255,80,80,0.25); }
      .btn-success { background:rgba(0,255,170,0.1); color:#00ffaa; border:1px solid rgba(0,255,170,0.25); }
      .btn-warning { background:rgba(255,170,0,0.1); color:#ffaa00; border:1px solid rgba(255,170,0,0.25); }
      .btn:disabled { opacity:.4; cursor:not-allowed; }
      .btn-sm { font-size:.72rem; padding:.3rem .65rem; }

      .badge { display:inline-block; font-size:.68rem; font-weight:700; padding:.15rem .45rem; border-radius:4px; }
      .badge-green { background:rgba(0,255,170,0.12); color:#00ffaa; }
      .badge-red { background:rgba(255,80,80,0.12); color:#ff5050; }
      .badge-blue { background:rgba(0,212,255,0.12); color:#00d4ff; }
      .badge-yellow { background:rgba(255,170,0,0.12); color:#ffaa00; }
      .badge-gray { background:rgba(255,255,255,0.08); color:rgba(255,255,255,0.5); }

      table { width:100%; border-collapse:collapse; font-size:.82rem; }
      th { text-align:left; padding:.55rem .75rem; font-size:.65rem; font-weight:700; letter-spacing:.5px; color:rgba(255,255,255,0.3); text-transform:uppercase; border-bottom:1px solid rgba(255,255,255,0.06); white-space:nowrap; }
      td { padding:.65rem .75rem; border-bottom:1px solid rgba(255,255,255,0.04); vertical-align:middle; }
      tr:last-child td { border-bottom:none; }
      tr:hover td { background:rgba(255,255,255,0.015); }
      .table-wrap { overflow-x:auto; }

      .input { background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.1); border-radius:8px; padding:.55rem .85rem; color:#fff; font-family:inherit; font-size:.85rem; outline:none; transition:border .15s; }
      .input:focus { border-color:rgba(0,255,170,0.4); }
      .input-label { font-size:.72rem; color:rgba(255,255,255,0.4); margin-bottom:.3rem; font-weight:600; }

      .modal-overlay { position:fixed; inset:0; background:rgba(0,0,0,0.85); backdrop-filter:blur(6px); z-index:1000; display:flex; align-items:center; justifyContent:center; padding:1rem; }
      .modal { background:#0d0f1a; border:1px solid rgba(255,255,255,0.12); border-radius:14px; width:100%; max-width:500px; }
      .modal-hd { padding:1.2rem 1.4rem; border-bottom:1px solid rgba(255,255,255,0.07); font-weight:700; }
      .modal-body { padding:1.2rem 1.4rem; }
      .modal-footer { padding:.75rem 1.4rem 1.2rem; display:flex; justify-content:flex-end; gap:.6rem; }

      .empty-state { padding:2.5rem; text-align:center; color:rgba(255,255,255,0.3); font-size:.85rem; }
      .green { color:#00ffaa; }
      .red { color:#ff5050; }
      .muted { color:rgba(255,255,255,0.4); }
      .mono { font-family:monospace; }

      @keyframes spin { to { transform:rotate(360deg); } }
      .spinner { width:20px; height:20px; border:2px solid rgba(255,255,255,0.1); border-top-color:#00ffaa; border-radius:50%; animation:spin .7s linear infinite; display:inline-block; }

      @media (max-width:900px) {
        .grid-4 { grid-template-columns:repeat(2,1fr); }
        .grid-3 { grid-template-columns:repeat(2,1fr); }
      }
    `}</style>
  );
}
