import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function AlgoBotPage({ walletAddress, walletConnected, onConnect }) {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [subscribing, setSubscribing] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });

  const fetchInfo = async () => {
    const url = walletConnected ? `/api/algobot-info?wallet=${walletAddress}` : '/api/algobot-info';
    const res = await fetch(url);
    const d = await res.json();
    setInfo(d);
    setLoading(false);
  };

  useEffect(() => { fetchInfo(); }, [walletAddress, walletConnected]);

  const subscribe = async () => {
    if (!walletConnected) { onConnect(); return; }
    setSubscribing(true); setMsg({ type: '', text: '' });
    try {
      const res = await fetch('/api/subscribe', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddress }),
      });
      const d = await res.json();
      if (d.success) { setMsg({ type: 'success', text: d.message }); fetchInfo(); }
      else setMsg({ type: 'error', text: d.error });
    } catch (e) { setMsg({ type: 'error', text: 'Network error. Please try again.' }); }
    setSubscribing(false);
  };

  const price = info?.price ?? 100;
  const sub = info?.subscription;

  return (
    <>
      <Head><title>AlgoBot | SnipeXTrade</title></Head>

      {/* Hero */}
      <div style={{ textAlign: 'center', padding: '1rem 0 2rem' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '.5rem', background: 'var(--accent-bg)', border: '1px solid var(--border-strong)', borderRadius: 20, padding: '.35rem 1rem', fontSize: '.78rem', fontWeight: 600, color: 'var(--accent)', marginBottom: '1.25rem' }}>
          <svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M2 9.5V6.5L4.5 4L6.8 6L10.5 2" stroke="currentColor" strokeWidth="1.4"/><path d="M8 2H10.5V4.5" stroke="currentColor" strokeWidth="1.4"/></svg>
          Real market signals, executed automatically
        </div>
        <h1 style={{ fontSize: '2.1rem', fontWeight: 800, marginBottom: '.75rem', letterSpacing: '-0.02em' }}>Meet AlgoBot</h1>
        <p style={{ color: 'var(--text2)', fontSize: '1rem', maxWidth: 560, margin: '0 auto' }}>
          A momentum-based trading algorithm that watches the market for you and executes on your behalf — on the real exchange, at real prices. No screens to stare at, no trades to babysit.
        </p>
      </div>

      {/* How it works */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '2rem' }}>
        {[
          { title: 'Reads real momentum', desc: '24-hour price movement across BTC, ETH, SOL, BNB and XRP — the same kind of signal any technical trader watches.' },
          { title: 'Executes on the real market', desc: "Trades place directly on the exchange, not against SnipeXTrade's own book. We're not the counterparty to your trades." },
          { title: 'Sized to your risk', desc: 'Position size is a configured percentage of your balance per trade — never all-in on a single signal.' },
          { title: 'Transparent, not a black box', desc: 'Every trade AlgoBot makes is logged with the reason behind it. You can see exactly why it acted.' },
        ].map((f, i) => (
          <div key={i} className="card">
            <div style={{ fontWeight: 700, marginBottom: '.4rem', fontSize: '.92rem' }}>{f.title}</div>
            <div style={{ color: 'var(--text2)', fontSize: '.82rem', lineHeight: 1.5 }}>{f.desc}</div>
          </div>
        ))}
      </div>

      {/* Pricing / subscribe card */}
      <div className="card" style={{ maxWidth: 480, margin: '0 auto 2rem', textAlign: 'center' }}>
        {loading ? (
          <div className="empty-state">Loading...</div>
        ) : sub?.active ? (
          <>
            <div style={{ color: 'var(--accent)', fontWeight: 700, fontSize: '1.1rem', marginBottom: '.5rem' }}>✓ AlgoBot is active on your account</div>
            <div style={{ color: 'var(--text2)', fontSize: '.85rem', marginBottom: '1.25rem' }}>
              Active until {new Date(sub.expiresAt).toLocaleDateString()}
            </div>
            <button className="btn btn-secondary btn-full" onClick={subscribe} disabled={subscribing}>
              {subscribing ? 'Extending...' : `Extend another 30 days — $${price} USDT`}
            </button>
          </>
        ) : (
          <>
            <div style={{ fontSize: '2.2rem', fontWeight: 800, marginBottom: '.25rem' }}>
              ${price}<span style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text2)' }}>/month</span>
            </div>
            <div style={{ color: 'var(--text2)', fontSize: '.82rem', marginBottom: '1.5rem' }}>Charged from your USDT balance. Cancel anytime — no refunds on the current period.</div>
            <button className="btn btn-primary btn-full" onClick={subscribe} disabled={subscribing}>
              {subscribing ? 'Activating...' : walletConnected ? 'Subscribe to AlgoBot' : 'Sign up to subscribe'}
            </button>
          </>
        )}

        {msg.text && (
          <div style={{ marginTop: '1rem', padding: '.65rem .9rem', borderRadius: 8, fontSize: '.8rem',
            background: msg.type === 'error' ? 'var(--danger-bg)' : 'var(--accent-bg)',
            color: msg.type === 'error' ? 'var(--danger)' : 'var(--accent)' }}>
            {msg.text}
          </div>
        )}
      </div>

      {/* Recent activity — real trades, not a promise */}
      {info?.recentTrades?.length > 0 && (
        <div style={{ maxWidth: 560, margin: '0 auto 2rem' }}>
          <div style={{ fontWeight: 700, marginBottom: '.75rem', fontSize: '.9rem' }}>Recent AlgoBot activity</div>
          <div className="card" style={{ padding: 0 }}>
            {info.recentTrades.map((t, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '.75rem 1rem', borderBottom: i < info.recentTrades.length - 1 ? '1px solid var(--border)' : 'none' }}>
                <div>
                  <div style={{ fontSize: '.85rem', fontWeight: 600 }}>{t.direction === 'buy' ? '▲' : '▼'} {t.symbol}</div>
                  <div style={{ fontSize: '.72rem', color: 'var(--text3)' }}>{t.signalReason}</div>
                </div>
                <div className="mono" style={{ fontWeight: 700, color: (t.pnl || 0) >= 0 ? 'var(--accent)' : 'var(--danger)' }}>
                  {(t.pnl || 0) >= 0 ? '+' : ''}${(t.pnl || 0).toFixed(2)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ maxWidth: 560, margin: '0 auto', fontSize: '.75rem', color: 'var(--text3)', textAlign: 'center', lineHeight: 1.6 }}>
        AlgoBot trades based on real market data but past activity does not guarantee future results, and trading carries risk of loss. See our <a href="/risk-disclaimer" style={{ color: 'var(--accent)' }}>Risk Disclaimer</a> before subscribing.
      </div>
    </>
  );
}
