import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function AlgoBotPage({ walletAddress, walletConnected, onConnect }) {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [subscribing, setSubscribing] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [fundData, setFundData] = useState(null);
  const [fundQrDataUrl, setFundQrDataUrl] = useState('');
  const [txHash, setTxHash] = useState('');
  const [fundAmount, setFundAmount] = useState('');
  const [funding, setFunding] = useState(false);
  const [showFund, setShowFund] = useState(false);

  useEffect(() => {
    const addr = fundData?.algoBotDepositAddress;
    if (!addr) { setFundQrDataUrl(''); return; }
    let cancelled = false;
    import('qrcode').then(QRCode => {
      QRCode.toDataURL(addr, { width: 176, margin: 1, color: { dark: '#000000', light: '#ffffff' } })
        .then(url => { if (!cancelled) setFundQrDataUrl(url); })
        .catch(() => {});
    });
    return () => { cancelled = true; };
  }, [fundData?.algoBotDepositAddress]);

  const fetchInfo = async () => {
    const url = walletConnected ? `/api/algobot-info?wallet=${walletAddress}` : '/api/algobot-info';
    const res = await fetch(url);
    const d = await res.json();
    setInfo(d);
    setLoading(false);
  };

  const fetchFundData = async () => {
    if (!walletConnected) return;
    const res = await fetch(`/api/algobot-deposit?wallet=${walletAddress}`);
    const d = await res.json();
    if (!d.error) setFundData(d);
  };

  useEffect(() => { fetchInfo(); fetchFundData(); }, [walletAddress, walletConnected]);

  const submitFunding = async () => {
    if (!txHash.trim() || !fundAmount) { setMsg({ type: 'error', text: 'Enter both the amount and transaction hash.' }); return; }
    setFunding(true); setMsg({ type: '', text: '' });
    try {
      const res = await fetch('/api/algobot-deposit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddress, txHash: txHash.trim(), amountUsdt: parseFloat(fundAmount) }),
      });
      const d = await res.json();
      if (d.success) { setMsg({ type: 'success', text: d.message }); setTxHash(''); setFundAmount(''); fetchFundData(); }
      else setMsg({ type: 'error', text: d.error });
    } catch (e) { setMsg({ type: 'error', text: 'Network error.' }); }
    setFunding(false);
  };

  const copy = (text) => { navigator.clipboard?.writeText(text); setMsg({ type: 'success', text: 'Address copied.' }); setTimeout(() => setMsg({ type: '', text: '' }), 2000); };

  const toggleBot = async () => {
    setToggling(true);
    try {
      const res = await fetch('/api/bot-toggle', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddress, running: !info?.subscription?.botRunning }),
      });
      const d = await res.json();
      if (d.success) fetchInfo(); else setMsg({ type: 'error', text: d.error });
    } catch (e) { setMsg({ type: 'error', text: 'Network error.' }); }
    setToggling(false);
  };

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

      {/* Fund AlgoBot — separate balance from the main OTC wallet, funds only this */}
      {walletConnected && (
        <div className="card" style={{ maxWidth: 480, margin: '0 auto 1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: '.9rem' }}>AlgoBot Balance</div>
              <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 800, color: 'var(--accent)' }}>${(fundData?.algoBotBalance || 0).toFixed(2)}</div>
            </div>
            <button className="btn btn-secondary" onClick={() => setShowFund(s => !s)}>{showFund ? 'Hide' : 'Fund'}</button>
          </div>
          <div style={{ fontSize: '.72rem', color: 'var(--text3)', marginTop: '.4rem' }}>
            Separate from your main OTC balance — this is what AlgoBot subscribes and trades with.
          </div>

          {showFund && (
            <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
              <div className="input-label">Your AlgoBot deposit address (BEP-20)</div>
              <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: '.85rem' }}>
                {fundQrDataUrl && (
                  <div style={{ flexShrink: 0, textAlign: 'center' }}>
                    <img src={fundQrDataUrl} alt="AlgoBot deposit address QR code" width={100} height={100}
                      style={{ borderRadius: 8, background: '#fff', padding: 6 }} />
                    <div style={{ fontSize: '.64rem', color: 'var(--text3)', marginTop: '.3rem', maxWidth: 100 }}>
                      Or scan from Binance or your wallet app
                    </div>
                  </div>
                )}
                <div style={{ flex: 1, minWidth: 160, display: 'flex', gap: '.5rem' }}>
                  <div className="mono" style={{ flex: 1, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: '.6rem .75rem', fontSize: '.75rem', wordBreak: 'break-all' }}>
                    {fundData?.algoBotDepositAddress || 'Loading...'}
                  </div>
                  <button className="btn btn-secondary" style={{ flexShrink: 0 }} onClick={() => copy(fundData?.algoBotDepositAddress)}>Copy</button>
                </div>
              </div>
              <div style={{ fontSize: '.72rem', color: '#ffaa00', marginBottom: '1rem' }}>
                ⚠ Send USDT (BEP-20 / BNB Smart Chain) only, to this exact address. This is a unique address just for your AlgoBot funding.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '.6rem', marginBottom: '.85rem' }}>
                <div>
                  <div className="input-label">Amount sent (USDT)</div>
                  <input className="input mono" type="number" value={fundAmount} onChange={e => setFundAmount(e.target.value)} placeholder="100" />
                </div>
                <div>
                  <div className="input-label">Transaction hash</div>
                  <input className="input mono" value={txHash} onChange={e => setTxHash(e.target.value)} placeholder="0x..." />
                </div>
              </div>
              <button className="btn btn-primary btn-full" onClick={submitFunding} disabled={funding}>
                {funding ? 'Verifying...' : 'Submit Deposit'}
              </button>
            </div>
          )}
        </div>
      )}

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

            <div style={{ background: sub.botRunning ? 'var(--accent-bg)' : 'var(--surface)', border: '1px solid var(--border-strong)', borderRadius: 10, padding: '1rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 700, fontSize: '.9rem', color: sub.botRunning ? 'var(--accent)' : 'var(--text)' }}>
                  {sub.botRunning ? '● Running' : '○ Stopped'}
                </div>
                <div style={{ fontSize: '.72rem', color: 'var(--text3)' }}>
                  {sub.botRunning ? 'Trading automatically on real signals' : 'Subscribed, but not placing trades right now'}
                </div>
              </div>
              <button className={`btn ${sub.botRunning ? 'btn-sell' : 'btn-buy'}`} disabled={toggling} onClick={toggleBot}>
                {toggling ? '...' : sub.botRunning ? 'Stop' : 'Start'}
              </button>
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
            <div style={{ color: 'var(--text2)', fontSize: '.82rem', marginBottom: '1.5rem' }}>Charged from your AlgoBot balance (above). Cancel anytime — no refunds on the current period.</div>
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
