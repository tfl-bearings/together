import Head from 'next/head';
import Link from 'next/link';
import { useState, useEffect } from 'react';

export default function Landing() {
  const [prices, setPrices] = useState({});

  useEffect(() => {
    fetch('/api/prices').then(r => r.json()).then(d => setPrices(d.assets || {})).catch(() => {});
  }, []);

  const featured = ['BTC', 'ETH', 'SOL', 'GOLD', 'AAPL', 'TSLA'];

  return (
    <>
      <Head>
        <title>SnipeXTrade — Trade Crypto, Metals & Stocks with USDT</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300;400;500;600;700;800&display=swap" rel="stylesheet" />
      </Head>
      <style>{`
        *, *::before, *::after { box-sizing:border-box; margin:0; padding:0; }
        body { background:#060810; color:#fff; font-family:'Space Grotesk',sans-serif; }
        a { color:inherit; text-decoration:none; }
        .btn { display:inline-flex; align-items:center; gap:.4rem; font-family:inherit; font-weight:700; font-size:.9rem; padding:.65rem 1.4rem; border-radius:10px; border:none; cursor:pointer; transition:all .15s; }
        .btn-primary { background:linear-gradient(135deg,#00d4ff,#00ffaa); color:#000; }
        .btn-primary:hover { opacity:.9; transform:translateY(-1px); }
        .btn-outline { background:transparent; color:#fff; border:1px solid rgba(255,255,255,0.2); }
        .btn-outline:hover { border-color:rgba(0,255,170,0.4); color:#00ffaa; }
        .card { background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.07); border-radius:12px; padding:1.5rem; }
        @media (max-width:520px) {
          .landing-nav { padding:0 1rem !important; }
          .landing-nav-secondary { display:none !important; }
          .btn { min-height:44px; }
        }
      `}</style>

      {/* Nav */}
      <nav className="landing-nav" style={{ position:'fixed', top:0, left:0, right:0, height:60, background:'rgba(6,8,16,0.95)', backdropFilter:'blur(12px)', borderBottom:'1px solid rgba(255,255,255,0.06)', display:'flex', alignItems:'center', justifyContent:'space-between', padding:'0 2rem', zIndex:100 }}>
        <div style={{ fontWeight:800, fontSize:'1.1rem' }}>
          SNIPE<span style={{ color:'#00d4ff' }}>X</span><span style={{ color:'#00ffaa' }}>TRADE</span>
        </div>
        <div style={{ display:'flex', gap:'1rem', alignItems:'center' }}>
          <Link href="/dashboard" className="btn btn-outline landing-nav-secondary" style={{ padding:'.4rem 1rem', fontSize:'.82rem' }}>Dashboard</Link>
          <Link href="/trade" className="btn btn-primary" style={{ padding:'.4rem 1rem', fontSize:'.82rem' }}>Start Trading</Link>
        </div>
      </nav>

      {/* Hero */}
      <section style={{ minHeight:'100vh', display:'flex', alignItems:'center', justifyContent:'center', padding:'6rem 2rem 4rem', textAlign:'center', position:'relative', overflow:'hidden' }}>
        <div style={{ position:'absolute', top:'20%', left:'50%', transform:'translateX(-50%)', width:600, height:600, background:'radial-gradient(circle, rgba(0,212,255,0.06) 0%, transparent 70%)', pointerEvents:'none' }} />
        <div style={{ maxWidth:750, position:'relative' }}>
          <div style={{ display:'inline-block', background:'rgba(0,255,170,0.08)', border:'1px solid rgba(0,255,170,0.2)', borderRadius:20, padding:'.35rem 1rem', fontSize:'.8rem', fontWeight:600, color:'#00ffaa', marginBottom:'1.5rem', letterSpacing:'.5px' }}>
            ⚡ INSTANT EXECUTION, NO SLIPPAGE
          </div>
          <h1 style={{ fontSize:'clamp(2.5rem, 6vw, 4rem)', fontWeight:800, letterSpacing:'-1px', lineHeight:1.1, marginBottom:'1.25rem' }}>
            Trade Crypto, Metals<br />& Stocks with{' '}
            <span style={{ background:'linear-gradient(135deg,#00d4ff,#00ffaa)', WebkitBackgroundClip:'text', WebkitTextFillColor:'transparent' }}>USDT</span>
          </h1>
          <p style={{ fontSize:'1.1rem', color:'rgba(255,255,255,0.55)', lineHeight:1.7, maxWidth:550, margin:'0 auto 2.5rem' }}>
            Live prices, up to 10x leverage, and instant execution. No volatility surprises — trade in stable USDT.
          </p>
          <div style={{ display:'flex', gap:'1rem', justifyContent:'center', flexWrap:'wrap' }}>
            <Link href="/trade" className="btn btn-primary" style={{ fontSize:'1rem', padding:'.8rem 2rem' }}>Start Trading →</Link>
            <Link href="/wallet" className="btn btn-outline" style={{ fontSize:'1rem', padding:'.8rem 2rem' }}>Deposit USDT</Link>
          </div>
        </div>
      </section>

      {/* Live prices ticker */}
      <section style={{ padding:'0 2rem 5rem' }}>
        <div style={{ maxWidth:1100, margin:'0 auto' }}>
          <div style={{ textAlign:'center', marginBottom:'2rem' }}>
            <div style={{ fontSize:'1.6rem', fontWeight:700, marginBottom:'.5rem' }}>Live Market Prices</div>
            <div style={{ color:'rgba(255,255,255,0.4)', fontSize:'.9rem' }}>Real-time prices updated every 30 seconds</div>
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(160px, 1fr))', gap:'.75rem' }}>
            {featured.map(sym => {
              const a = prices[sym];
              if (!a) return (
                <div key={sym} className="card" style={{ textAlign:'center', padding:'1rem' }}>
                  <div style={{ fontSize:'1.3rem', marginBottom:'.3rem' }}>—</div>
                  <div style={{ fontWeight:600 }}>{sym}</div>
                  <div style={{ color:'rgba(255,255,255,0.3)', fontSize:'.75rem' }}>Loading...</div>
                </div>
              );
              return (
                <div key={sym} className="card" style={{ textAlign:'center', padding:'1rem' }}>
                  <div style={{ fontSize:'1.3rem', marginBottom:'.3rem' }}>{a.icon}</div>
                  <div style={{ fontWeight:700, fontSize:'.9rem' }}>{a.symbol}</div>
                  <div style={{ fontFamily:'monospace', fontWeight:700, fontSize:'.95rem', margin:'.25rem 0' }}>
                    ${a.price < 1 ? a.price.toFixed(4) : a.price.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}
                  </div>
                  <div style={{ fontSize:'.75rem', fontWeight:600, color:(a.change24h||0)>=0?'#00ffaa':'#ff5050' }}>
                    {(a.change24h||0)>=0?'+':''}{(a.change24h||0).toFixed(2)}%
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Features */}
      <section style={{ padding:'4rem 2rem', background:'rgba(255,255,255,0.01)', borderTop:'1px solid rgba(255,255,255,0.05)', borderBottom:'1px solid rgba(255,255,255,0.05)' }}>
        <div style={{ maxWidth:1100, margin:'0 auto' }}>
          <div style={{ textAlign:'center', marginBottom:'3rem' }}>
            <div style={{ fontSize:'1.6rem', fontWeight:700, marginBottom:'.5rem' }}>Why SnipeXTrade Pro?</div>
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(240px, 1fr))', gap:'1.25rem' }}>
            {[
              { icon:'🔒', title:'Secure & Stable', desc:'All balances in USDT. No exposure to SOL price volatility.' },
              { icon:'⚡', title:'Up to 10x Leverage', desc:'Amplify your positions with up to 10x leverage on all assets.' },
              { icon:'🌍', title:'All Markets', desc:'Crypto, gold, silver, and stocks — all in one platform.' },
              { icon:'📊', title:'Real-time Prices', desc:'Live prices from top data providers, updated every 30 seconds.' },
              { icon:'🛡️', title:'Custodial Wallet Security', desc:'Deposits are held in a company-controlled wallet and tracked as a USDT balance in your account. Withdrawals are reviewed before release — see our Risk Disclaimer for details.' },
              { icon:'💬', title:'24/7 Support', desc:'Dedicated support team available around the clock.' },
            ].map((f, i) => (
              <div key={i} className="card">
                <div style={{ fontSize:'1.75rem', marginBottom:'.75rem' }}>{f.icon}</div>
                <div style={{ fontWeight:700, fontSize:'.95rem', marginBottom:'.4rem' }}>{f.title}</div>
                <div style={{ fontSize:'.82rem', color:'rgba(255,255,255,0.45)', lineHeight:1.6 }}>{f.desc}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Custody & Execution transparency */}
      <section style={{ padding:'4rem 2rem', borderTop:'1px solid rgba(255,255,255,0.05)' }}>
        <div style={{ maxWidth:800, margin:'0 auto' }}>
          <div style={{ textAlign:'center', marginBottom:'2rem' }}>
            <div style={{ fontSize:'1.6rem', fontWeight:700, marginBottom:'.5rem' }}>How Custody & Execution Work</div>
            <div style={{ color:'rgba(255,255,255,0.4)', fontSize:'.9rem' }}>Plain-language summary — full terms in our Risk Disclaimer</div>
          </div>
          <div className="card" style={{ lineHeight:1.8, fontSize:'.9rem', color:'rgba(255,255,255,0.75)' }}>
            <p style={{ marginBottom:'1rem' }}><strong>This is a custodial platform.</strong> When you deposit USDT, it is sent to a wallet controlled by SnipeXTrade, not an address you individually control. Your dashboard balance is a ledger entry we maintain, not an on-chain balance you can move without going through us.</p>
            <p style={{ marginBottom:'1rem' }}><strong>Trades execute against SnipeXTrade, not a public order book.</strong> We quote you a price (market price plus a spread) and take the other side of your trade. This is how we offer instant execution with no slippage — but it also means your gains and losses are settled directly against our pool, not matched with another trader.</p>
            <p style={{ marginBottom:0 }}><strong>Withdrawals are manually reviewed</strong> before funds are released back to your wallet, typically within 24 hours. This is a fraud-prevention control, and it means withdrawals are not instant or fully automated.</p>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section style={{ padding:'5rem 2rem', textAlign:'center' }}>
        <div style={{ fontSize:'2rem', fontWeight:800, marginBottom:'1rem' }}>Ready to start trading?</div>
        <div style={{ color:'rgba(255,255,255,0.5)', marginBottom:'2rem' }}>Sign up and deposit USDT to begin</div>
        <Link href="/trade" className="btn btn-primary" style={{ fontSize:'1rem', padding:'.85rem 2.5rem' }}>Open Your First Trade →</Link>
      </section>

      {/* Footer */}
      <footer style={{ borderTop:'1px solid rgba(255,255,255,0.06)', padding:'1.5rem 2rem', display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:'.75rem', fontSize:'.78rem', color:'rgba(255,255,255,0.3)' }}>
        <div>© 2026 SnipeXTrade. All rights reserved.</div>
        <div style={{ display:'flex', gap:'1.5rem' }}>
          {['/terms', '/privacy', '/risk-disclaimer', '/support'].map(h => (
            <Link key={h} href={h} style={{ textTransform:'capitalize' }}>{h.slice(1).replace('-', ' ')}</Link>
          ))}
        </div>
      </footer>
    </>
  );
}
