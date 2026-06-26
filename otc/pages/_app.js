import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import Link from 'next/link';

function CursorCanvas() {
  const canvasRef = useRef(null);
  useEffect(() => {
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
  }, []);
  return <canvas ref={canvasRef} style={{ position:'fixed', top:0, left:0, width:'100%', height:'100%', pointerEvents:'none', zIndex:9999 }} />;
}

const navItems = [
  { section: 'TRADING', items: [
    { href: '/dashboard', label: 'Dashboard', icon: '📊' },
    { href: '/trade', label: 'Trade', icon: '⚡' },
    { href: '/history', label: 'History', icon: '📋' },
  ]},
  { section: 'ACCOUNT', items: [
    { href: '/wallet', label: 'Wallet', icon: '💳' },
    { href: '/settings', label: 'Settings', icon: '⚙️' },
    { href: '/support', label: 'Support', icon: '💬' },
  ]},
];

export default function App({ Component, pageProps }) {
  const router = useRouter();
  const [walletAddress, setWalletAddress] = useState('');
  const [walletConnected, setWalletConnected] = useState(false);
  const [showWalletModal, setShowWalletModal] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [maintenance, setMaintenance] = useState(false);
  const [maintenanceMsg, setMaintenanceMsg] = useState('');

  useEffect(() => {
    const saved = localStorage.getItem('walletAddress');
    if (saved) { setWalletAddress(saved); setWalletConnected(true); }
  }, []);

  useEffect(() => {
    fetch('/api/maintenance-status').then(r => r.json()).then(d => {
      setMaintenance(d.enabled || false);
      setMaintenanceMsg(d.message || '');
    }).catch(() => {});
  }, []);

  const connectWallet = async (type) => {
    setConnecting(true);
    try {
      let address = '';
      if (type === 'phantom') {
        const sol = window.solana || window.phantom?.solana;
        if (!sol?.isPhantom) { window.open('https://phantom.app/', '_blank'); setConnecting(false); return; }
        const r = await sol.connect(); address = r.publicKey.toString();
      } else if (type === 'solflare') {
        const sf = window.solflare;
        if (!sf?.isSolflare) { window.open('https://solflare.com/', '_blank'); setConnecting(false); return; }
        await sf.connect(); address = sf.publicKey.toString();
      } else if (type === 'metamask') {
        if (!window.ethereum) { window.open('https://metamask.io/', '_blank'); setConnecting(false); return; }
        const accs = await window.ethereum.request({ method: 'eth_requestAccounts' }); address = accs[0];
      }
      if (address) {
        localStorage.setItem('walletAddress', address);
        setWalletAddress(address);
        setWalletConnected(true);
        setShowWalletModal(false);
        // Register user in DB
        await fetch('/api/register', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ walletAddress: address }) }).catch(() => {});
        router.push('/dashboard');
      }
    } catch (e) { console.error(e); }
    setConnecting(false);
  };

  const disconnectWallet = () => {
    localStorage.removeItem('walletAddress');
    setWalletAddress(''); setWalletConnected(false);
    router.push('/');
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
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300;400;500;600;700;800&display=swap" rel="stylesheet" />
      </Head>
      <CursorCanvas />

      <style>{`
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        html, body { height: 100%; background: #060810; color: #fff; font-family: 'Space Grotesk', sans-serif; }
        a { color: inherit; text-decoration: none; }

        /* Navbar */
        .navbar { position: fixed; top: 0; left: 0; right: 0; height: 56px; background: rgba(6,8,16,0.95); backdrop-filter: blur(12px); border-bottom: 1px solid rgba(255,255,255,0.06); display: flex; align-items: center; justify-content: space-between; padding: 0 1.5rem; z-index: 100; }
        .nav-logo { font-weight: 800; font-size: 1rem; letter-spacing: -0.5px; }
        .nav-logo .x { color: #00d4ff; }
        .nav-logo .trade { color: #00ffaa; }
        .connect-btn { background: linear-gradient(135deg, #00d4ff, #00ffaa); color: #000; font-weight: 700; font-size: .8rem; padding: .4rem 1rem; border: none; border-radius: 8px; cursor: pointer; font-family: inherit; }
        .wallet-badge { background: rgba(0,255,170,0.08); border: 1px solid rgba(0,255,170,0.2); border-radius: 8px; padding: .3rem .75rem; font-size: .75rem; color: #00ffaa; cursor: pointer; display: flex; align-items: center; gap: .5rem; }

        /* Layout */
        .main-layout { display: flex; padding-top: 56px; min-height: 100vh; }
        .sidebar { width: 220px; position: fixed; top: 56px; left: 0; bottom: 0; background: rgba(255,255,255,0.02); border-right: 1px solid rgba(255,255,255,0.05); padding: 1.5rem 1rem; overflow-y: auto; }
        .nav-section { margin-bottom: 1.5rem; }
        .nav-section-label { font-size: .65rem; font-weight: 700; letter-spacing: 1px; color: rgba(255,255,255,0.25); padding: 0 .5rem; margin-bottom: .5rem; }
        .nav-item { display: flex; align-items: center; gap: .6rem; padding: .5rem .75rem; border-radius: 8px; font-size: .85rem; color: rgba(255,255,255,0.5); transition: all .15s; margin-bottom: 2px; cursor: pointer; }
        .nav-item:hover { background: rgba(255,255,255,0.04); color: rgba(255,255,255,0.8); }
        .nav-item.active { background: rgba(0,255,170,0.08); color: #00ffaa; border: 1px solid rgba(0,255,170,0.15); }
        .content { margin-left: 220px; flex: 1; padding: 2rem; max-width: calc(100vw - 220px); }

        /* Cards */
        .card { background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.07); border-radius: 12px; padding: 1.25rem; }
        .card-title { font-size: .72rem; font-weight: 600; letter-spacing: .5px; color: rgba(255,255,255,0.35); text-transform: uppercase; margin-bottom: .4rem; }
        .card-value { font-size: 1.6rem; font-weight: 700; }
        .card-value.green { color: #00ffaa; }
        .card-value.red { color: #ff5050; }
        .grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1rem; }
        .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1rem; }
        .grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1rem; }
        .page-title { font-size: 1.4rem; font-weight: 700; }

        /* Buttons */
        .btn { display: inline-flex; align-items: center; gap: .4rem; font-family: inherit; font-weight: 600; font-size: .85rem; padding: .55rem 1.1rem; border-radius: 8px; border: none; cursor: pointer; transition: all .15s; }
        .btn-primary { background: linear-gradient(135deg, #00d4ff, #00ffaa); color: #000; }
        .btn-primary:hover { opacity: .9; }
        .btn-secondary { background: rgba(255,255,255,0.06); color: rgba(255,255,255,0.8); border: 1px solid rgba(255,255,255,0.1); }
        .btn-secondary:hover { background: rgba(255,255,255,0.1); }
        .btn-danger { background: rgba(255,80,80,0.12); color: #ff5050; border: 1px solid rgba(255,80,80,0.25); }
        .btn-buy { background: rgba(0,255,170,0.12); color: #00ffaa; border: 1px solid rgba(0,255,170,0.25); font-weight: 700; }
        .btn-buy:hover { background: rgba(0,255,170,0.2); }
        .btn-sell { background: rgba(255,80,80,0.12); color: #ff5050; border: 1px solid rgba(255,80,80,0.25); font-weight: 700; }
        .btn-sell:hover { background: rgba(255,80,80,0.2); }
        .btn:disabled { opacity: .4; cursor: not-allowed; }
        .btn-full { width: 100%; justify-content: center; padding: .75rem; }

        /* Badges */
        .badge { display: inline-block; font-size: .7rem; font-weight: 700; padding: .15rem .5rem; border-radius: 4px; letter-spacing: .3px; }
        .badge-green { background: rgba(0,255,170,0.12); color: #00ffaa; }
        .badge-red { background: rgba(255,80,80,0.12); color: #ff5050; }
        .badge-blue { background: rgba(0,212,255,0.12); color: #00d4ff; }
        .badge-yellow { background: rgba(255,170,0,0.12); color: #ffaa00; }

        /* Table */
        .table-wrap { overflow-x: auto; }
        table { width: 100%; border-collapse: collapse; font-size: .82rem; }
        th { text-align: left; padding: .6rem .75rem; font-size: .68rem; font-weight: 700; letter-spacing: .5px; color: rgba(255,255,255,0.3); text-transform: uppercase; border-bottom: 1px solid rgba(255,255,255,0.06); }
        td { padding: .7rem .75rem; border-bottom: 1px solid rgba(255,255,255,0.04); }
        tr:last-child td { border-bottom: none; }
        tr:hover td { background: rgba(255,255,255,0.02); }

        /* Inputs */
        .input { background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.1); border-radius: 8px; padding: .65rem .9rem; color: #fff; font-family: inherit; font-size: .9rem; width: 100%; outline: none; transition: border .15s; }
        .input:focus { border-color: rgba(0,255,170,0.4); }
        .input-label { font-size: .75rem; color: rgba(255,255,255,0.45); margin-bottom: .35rem; font-weight: 600; }

        /* Modal */
        .modal-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.8); backdrop-filter: blur(6px); z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 1rem; }
        .modal { background: #0d0f1a; border: 1px solid rgba(255,255,255,0.12); border-radius: 16px; width: 100%; max-width: 480px; overflow: hidden; }
        .modal-hd { padding: 1.3rem 1.5rem 1rem; border-bottom: 1px solid rgba(255,255,255,0.07); }
        .modal-title { font-weight: 700; font-size: 1.05rem; }
        .modal-sub { color: rgba(255,255,255,0.4); font-size: .82rem; margin-top: .2rem; }
        .modal-body { padding: 1.3rem 1.5rem; }
        .modal-footer { padding: .75rem 1.5rem 1.2rem; display: flex; justify-content: flex-end; gap: .75rem; }

        /* Bottom nav (mobile) */
        .bottom-nav { display: none; position: fixed; bottom: 0; left: 0; right: 0; background: rgba(6,8,16,0.97); border-top: 1px solid rgba(255,255,255,0.07); padding: .4rem 0 .5rem; z-index: 100; }
        .bn-item { display: flex; flex-direction: column; align-items: center; gap: .15rem; font-size: .58rem; color: rgba(255,255,255,0.4); padding: .2rem .5rem; min-width: 48px; cursor: pointer; }
        .bn-item.active { color: #00ffaa; }
        .bn-icon { font-size: 1.1rem; }

        /* Misc */
        .empty-state { padding: 2rem; text-align: center; color: rgba(255,255,255,0.3); font-size: .85rem; }
        .divider { height: 1px; background: rgba(255,255,255,0.06); margin: 1rem 0; }
        .green { color: #00ffaa; }
        .red { color: #ff5050; }
        .muted { color: rgba(255,255,255,0.4); }
        .mono { font-family: monospace; }

        @media (max-width: 768px) {
          .sidebar { display: none; }
          .content { margin-left: 0; max-width: 100vw; padding: 1rem; padding-bottom: 80px; }
          .grid-4 { grid-template-columns: repeat(2, 1fr); }
          .grid-3 { grid-template-columns: repeat(2, 1fr); }
          .bottom-nav { display: flex; justify-content: space-around; }
        }

        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes pulse { 0%,100% { opacity:1; } 50% { opacity:.4; } }
        .spinner { width: 20px; height: 20px; border: 2px solid rgba(255,255,255,0.1); border-top-color: #00ffaa; border-radius: 50%; animation: spin .8s linear infinite; }
      `}</style>

      {/* Navbar */}
      {!isPublicPage && (
        <nav className="navbar">
          <Link href="/" className="nav-logo">
            SNIPE<span className="x">X</span><span className="trade">TRADE</span>
          </Link>
          {walletConnected ? (
            <div className="wallet-badge" onClick={disconnectWallet} title="Click to disconnect">
              <div style={{ width:7, height:7, borderRadius:'50%', background:'#00ffaa' }} />
              {walletAddress.slice(0,6)}...{walletAddress.slice(-4)}
            </div>
          ) : (
            <button className="connect-btn" onClick={() => setShowWalletModal(true)}>Connect Wallet</button>
          )}
        </nav>
      )}

      {/* Wallet modal */}
      {showWalletModal && (
        <div className="modal-overlay" onClick={() => setShowWalletModal(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            {connecting && (
              <div style={{ position:'absolute', inset:0, background:'rgba(6,8,16,0.9)', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:'1rem', borderRadius:16, zIndex:10 }}>
                <div className="spinner" />
                <div style={{ fontSize:'.85rem', color:'#00ffaa' }}>Connecting...</div>
              </div>
            )}
            <div className="modal-hd">
              <div className="modal-title">Connect Wallet</div>
              <div className="modal-sub">Choose your wallet to access SnipeXTrade</div>
            </div>
            <div className="modal-body" style={{ display:'flex', flexDirection:'column', gap:'.75rem' }}>
              {[
                { id:'phantom', name:'Phantom', desc:'Solana wallet', logo:'https://phantom.app/img/phantom-logo.png' },
                { id:'solflare', name:'Solflare', desc:'Solana wallet', logo:'https://solflare.com/assets/logo.svg' },
                { id:'metamask', name:'MetaMask', desc:'EVM wallet', logo:'https://upload.wikimedia.org/wikipedia/commons/3/36/MetaMask_Fox.svg' },
              ].map(w => (
                <div key={w.id} onClick={() => connectWallet(w.id)} style={{ display:'flex', alignItems:'center', gap:'1rem', padding:'.85rem 1rem', background:'rgba(255,255,255,0.03)', border:'1px solid rgba(255,255,255,0.07)', borderRadius:10, cursor:'pointer', transition:'all .15s' }}
                  onMouseEnter={e => e.currentTarget.style.borderColor='rgba(0,255,170,0.3)'}
                  onMouseLeave={e => e.currentTarget.style.borderColor='rgba(255,255,255,0.07)'}>
                  <img src={w.logo} alt={w.name} style={{ width:32, height:32, objectFit:'contain' }} onError={e => e.target.style.display='none'} />
                  <div>
                    <div style={{ fontWeight:600, fontSize:'.9rem' }}>{w.name}</div>
                    <div style={{ fontSize:'.75rem', color:'rgba(255,255,255,0.4)' }}>{w.desc}</div>
                  </div>
                </div>
              ))}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowWalletModal(false)}>Cancel</button>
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
                    <span>{item.icon}</span>
                    {item.label}
                  </Link>
                ))}
              </div>
            ))}
          </aside>
          <main className="content">
            <Component {...pageProps} walletAddress={walletAddress} walletConnected={walletConnected} onConnect={() => setShowWalletModal(true)} />
          </main>
        </div>
      )}

      {/* Mobile bottom nav */}
      {!isPublicPage && (
        <nav className="bottom-nav">
          {[
            { href:'/dashboard', icon:'📊', label:'Dashboard' },
            { href:'/trade', icon:'⚡', label:'Trade' },
            { href:'/wallet', icon:'💳', label:'Wallet' },
            { href:'/history', icon:'📋', label:'History' },
            { href:'/settings', icon:'⚙️', label:'Settings' },
          ].map(item => (
            <Link key={item.href} href={item.href} className={`bn-item ${router.pathname === item.href ? 'active' : ''}`}>
              <span className="bn-icon">{item.icon}</span>
              {item.label}
            </Link>
          ))}
          {!walletConnected && (
            <button onClick={() => setShowWalletModal(true)} style={{ fontSize:'.6rem', padding:'.3rem .5rem', background:'linear-gradient(135deg,#00d4ff,#00ffaa)', border:'none', borderRadius:6, color:'#000', fontWeight:700, cursor:'pointer' }}>Connect</button>
          )}
        </nav>
      )}
    </>
  );
}
