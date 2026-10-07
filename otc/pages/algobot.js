import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function AlgoBotPage({ walletAddress, walletConnected, onConnect }) {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [subscribing, setSubscribing] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [showConfirm, setShowConfirm] = useState(false);
  const [agreed, setAgreed] = useState(false);

  // "I subscribed before" promotion
  const [showClaim, setShowClaim] = useState(false);
  const [claim, setClaim] = useState({ solanaAddress: '', txHash: '', note: '' });
  const [proof, setProof] = useState('');          // data: URL of the screenshot
  const [proofName, setProofName] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimMsg, setClaimMsg] = useState(null);

  const pickProof = (e) => {
    const file = e.target.files && e.target.files[0];
    setClaimMsg(null);
    if (!file) { setProof(''); setProofName(''); return; }
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) { setClaimMsg({ ok: false, text: 'Please choose a PNG, JPG or WebP image.' }); return; }
    if (file.size > 5 * 1024 * 1024) { setClaimMsg({ ok: false, text: 'That image is larger than 5 MB. Please send a smaller one.' }); return; }
    const reader = new FileReader();
    reader.onload = () => { setProof(String(reader.result)); setProofName(file.name); };
    reader.onerror = () => setClaimMsg({ ok: false, text: 'Could not read that file.' });
    reader.readAsDataURL(file);
  };

  const submitClaim = async (e) => {
    e.preventDefault();
    setClaimBusy(true); setClaimMsg(null);
    try {
      const res = await fetch('/api/bot-claim', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddress, solanaAddress: claim.solanaAddress.trim(), txHash: claim.txHash.trim(), note: claim.note, screenshotBase64: proof }),
      });
      const d = await res.json();
      if (d.success) { setClaimMsg({ ok: true, text: d.message }); setClaim({ solanaAddress: '', txHash: '', note: '' }); setProof(''); setProofName(''); }
      else setClaimMsg({ ok: false, text: d.error || 'Could not send your claim.' });
    } catch (e2) { setClaimMsg({ ok: false, text: 'Network error. Please try again.' }); }
    setClaimBusy(false);
  };

  const fetchInfo = async () => {
    const url = walletConnected ? `/api/algobot-info?wallet=${walletAddress}` : '/api/algobot-info';
    const res = await fetch(url);
    const d = await res.json();
    setInfo(d);
    setLoading(false);
  };

  useEffect(() => { fetchInfo(); }, [walletAddress, walletConnected]);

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

  const openConfirm = () => {
    if (!walletConnected) { onConnect(); return; }
    setAgreed(false);
    setShowConfirm(true);
  };

  const confirmSubscribe = async () => {
    setSubscribing(true); setMsg({ type: '', text: '' });
    try {
      const res = await fetch('/api/subscribe', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddress }),
      });
      const d = await res.json();
      if (d.success) { setMsg({ type: 'success', text: d.message }); setShowConfirm(false); fetchInfo(); }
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

            <button className="btn btn-secondary btn-full" onClick={openConfirm} disabled={subscribing}>
              Extend another 30 days — ${price} USDT
            </button>
          </>
        ) : (
          <>
            <div style={{ fontSize: '2.2rem', fontWeight: 800, marginBottom: '.25rem' }}>
              ${price}<span style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text2)' }}>/month</span>
            </div>
            <div style={{ color: 'var(--text2)', fontSize: '.82rem', marginBottom: '1.5rem' }}>Charged from your account balance. Cancel anytime — no refunds on the current period.</div>
            <button className="btn btn-primary btn-full" onClick={openConfirm} disabled={subscribing}>
              {walletConnected ? 'Subscribe to AlgoBot' : 'Sign up to subscribe'}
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

      {/* Previous-subscriber promotion */}
      <div className="card" style={{ maxWidth: 480, margin: '0 auto 2rem', border: '1px solid var(--border-strong)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginBottom: '.4rem' }}>
          <span style={{ background: 'var(--accent-bg)', color: 'var(--accent)', borderRadius: 20, padding: '.15rem .6rem', fontSize: '.7rem', fontWeight: 700 }}>LIMITED TIME</span>
          <div style={{ fontWeight: 700, fontSize: '.95rem' }}>Subscribed to AlgoBot before?</div>
        </div>
        <p style={{ color: 'var(--text2)', fontSize: '.85rem', lineHeight: 1.55, margin: '0 0 .9rem' }}>
          If you paid for AlgoBot on SnipeXTrade before it was taken offline, claim your <strong>first month free</strong>. Send the Solana wallet you paid from, the transaction hash, and a screenshot as proof. We check each claim by hand.
        </p>
        {!walletConnected ? (
          <button className="btn btn-secondary btn-full" onClick={onConnect}>Sign in to claim</button>
        ) : !showClaim ? (
          <button className="btn btn-secondary btn-full" onClick={() => { setShowClaim(true); setClaimMsg(null); }}>Claim my free month</button>
        ) : (
          <form onSubmit={submitClaim}>
            <div className="input-label">Solana wallet you paid from</div>
            <input className="input mono" placeholder="Paste the address from Phantom" value={claim.solanaAddress}
              onChange={e => setClaim({ ...claim, solanaAddress: e.target.value })} required style={{ marginBottom: '.7rem' }} />

            <div className="input-label">Transaction hash of your old payment</div>
            <input className="input mono" placeholder="Paste the transaction signature" value={claim.txHash}
              onChange={e => setClaim({ ...claim, txHash: e.target.value })} required style={{ marginBottom: '.7rem' }} />

            <div className="input-label">Screenshot showing the payment</div>
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={pickProof} style={{ marginBottom: '.3rem' }} />
            {proofName && <div style={{ fontSize: '.75rem', color: 'var(--accent)', marginBottom: '.5rem' }}>✓ {proofName}</div>}

            <div className="input-label">Anything else we should know (optional)</div>
            <textarea className="input" rows={2} maxLength={300} value={claim.note}
              onChange={e => setClaim({ ...claim, note: e.target.value })} style={{ marginBottom: '.7rem' }} />

            <div style={{ fontSize: '.72rem', color: 'var(--text3)', lineHeight: 1.5, marginBottom: '.8rem' }}>
              If approved, AlgoBot is free for 30 days on this account. <strong>When the free month ends, the normal ${price} subscription is charged automatically from your SnipeXTrade balance</strong> — it stops instead if your balance is too low, and you can cancel any time before then.
            </div>

            {claimMsg && (
              <div style={{ marginBottom: '.7rem', padding: '.6rem .8rem', borderRadius: 8, fontSize: '.8rem',
                background: claimMsg.ok ? 'var(--accent-bg)' : 'var(--danger-bg)', color: claimMsg.ok ? 'var(--accent)' : 'var(--danger)' }}>
                {claimMsg.text}
              </div>
            )}

            <div style={{ display: 'flex', gap: '.6rem' }}>
              <button type="button" className="btn btn-secondary btn-full" onClick={() => { setShowClaim(false); setClaimMsg(null); }} disabled={claimBusy}>Cancel</button>
              <button type="submit" className="btn btn-primary btn-full" disabled={claimBusy || !proof}>{claimBusy ? 'Sending...' : 'Send claim'}</button>
            </div>
          </form>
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

      {/* Checkout-style confirmation — billing terms only, not a feature explainer (user's already read that above) */}
      {showConfirm && (
        <div className="modal-overlay" onClick={() => !subscribing && setShowConfirm(false)}>
          <div className="modal" style={{ maxWidth: 440 }} onClick={e => e.stopPropagation()}>
            <div className="modal-hd">
              <div className="modal-title">Confirm Subscription</div>
            </div>
            <div className="modal-body">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 10, marginBottom: '1.25rem' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '.95rem' }}>AlgoBot</div>
                  <div style={{ fontSize: '.75rem', color: 'var(--text3)' }}>30-day access, auto-trading enabled</div>
                </div>
                <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 800, color: 'var(--accent)' }}>${price}<span style={{ fontSize: '.8rem', color: 'var(--text3)' }}>/mo</span></div>
              </div>

              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '.6rem', fontSize: '.78rem', color: 'var(--text2)', marginBottom: '1.25rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} style={{ marginTop: 2 }} />
                I agree to be charged <strong>${price} USDT</strong> from my account balance now, and again every 30 days, until I cancel.
              </label>

              {msg.type === 'error' && (
                <div style={{ marginBottom: '1rem', padding: '.65rem .9rem', borderRadius: 8, fontSize: '.8rem', background: 'var(--danger-bg)', color: 'var(--danger)' }}>
                  {msg.text}
                </div>
              )}

              <div style={{ display: 'flex', gap: '.6rem' }}>
                <button className="btn btn-secondary btn-full" onClick={() => setShowConfirm(false)} disabled={subscribing}>Cancel</button>
                <button className="btn btn-primary btn-full" onClick={confirmSubscribe} disabled={!agreed || subscribing}>
                  {subscribing ? 'Processing...' : 'Proceed to Subscribe'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
