import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function ReferralsPage({ walletAddress, walletConnected }) {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [communitySize, setCommunitySize] = useState('');
  const [monthlyVolume, setMonthlyVolume] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitMsg, setSubmitMsg] = useState({ type: '', text: '' });

  const fetchInfo = () => {
    fetch(`/api/referrals?wallet=${walletAddress}`).then(r => r.json()).then(d => { setInfo(d); setLoading(false); });
  };

  useEffect(() => {
    if (!walletConnected) { setLoading(false); return; }
    fetchInfo();
  }, [walletAddress, walletConnected]);

  const link = info?.referralCode && typeof window !== 'undefined'
    ? `${window.location.origin}/?ref=${info.referralCode}` : '';

  const copy = () => {
    navigator.clipboard?.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const submitApplication = async () => {
    setSubmitting(true); setSubmitMsg({ type: '', text: '' });
    try {
      const res = await fetch('/api/referral-apply', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddress, communitySize, monthlyVolume, message }),
      });
      const d = await res.json();
      if (d.success) { setSubmitMsg({ type: 'success', text: d.message }); fetchInfo(); }
      else setSubmitMsg({ type: 'error', text: d.error });
    } catch (e) { setSubmitMsg({ type: 'error', text: 'Network error.' }); }
    setSubmitting(false);
  };

  if (!walletConnected) {
    return <div style={{ textAlign:'center', padding:'3rem 1rem', color:'var(--text2)' }}>Sign up to apply for referral access.</div>;
  }
  if (loading) return <div className="empty-state">Loading...</div>;

  const pct = info?.commissionPercent || 40;

  // --- Not applied / rejected: show the application form ---
  if (info?.referralStatus === 'none' || info?.referralStatus === 'rejected') {
    return (
      <>
        <Head><title>Referrals | SnipeXTrade</title></Head>
        <div style={{ textAlign:'center', marginBottom:'2rem' }}>
          <h1 style={{ fontSize:'1.9rem', fontWeight:800, marginBottom:'.5rem' }}>Become a SnipeXTrade Referral Partner</h1>
          <p style={{ color:'var(--text2)', maxWidth:520, margin:'0 auto' }}>
            Referral access is by application. Tell us a bit about your audience and we'll review it personally.
          </p>
        </div>

        <div className="card" style={{ maxWidth:480, margin:'0 auto' }}>
          {info?.referralStatus === 'rejected' && (
            <div style={{ background:'rgba(255,80,80,0.06)', border:'1px solid rgba(255,80,80,0.2)', borderRadius:8, padding:'.75rem 1rem', marginBottom:'1rem', fontSize:'.8rem', color:'#ff5050' }}>
              Your previous application wasn't approved. You're welcome to apply again with more detail.
            </div>
          )}
          <div style={{ marginBottom:'.85rem' }}>
            <div className="input-label">Community / audience size</div>
            <input className="input" value={communitySize} onChange={e => setCommunitySize(e.target.value)} placeholder="e.g. 15,000 followers on Instagram" />
          </div>
          <div style={{ marginBottom:'.85rem' }}>
            <div className="input-label">Expected monthly trading volume you could bring</div>
            <input className="input" value={monthlyVolume} onChange={e => setMonthlyVolume(e.target.value)} placeholder="e.g. $20,000/month across ~30 traders" />
          </div>
          <div style={{ marginBottom:'1rem' }}>
            <div className="input-label">Anything else? (optional)</div>
            <textarea className="input" value={message} onChange={e => setMessage(e.target.value)} rows={3} style={{ resize:'vertical' }} placeholder="Tell us about your community" />
          </div>
          {submitMsg.text && (
            <div style={{ marginBottom:'1rem', padding:'.65rem .9rem', borderRadius:8, fontSize:'.8rem',
              background: submitMsg.type === 'error' ? 'var(--danger-bg)' : 'var(--accent-bg)',
              color: submitMsg.type === 'error' ? 'var(--danger)' : 'var(--accent)' }}>
              {submitMsg.text}
            </div>
          )}
          <button className="btn btn-primary btn-full" disabled={submitting} onClick={submitApplication}>
            {submitting ? 'Submitting...' : 'Submit Application'}
          </button>
        </div>
      </>
    );
  }

  // --- Pending review ---
  if (info?.referralStatus === 'pending') {
    return (
      <>
        <Head><title>Referrals | SnipeXTrade</title></Head>
        <div style={{ textAlign:'center', padding:'4rem 1rem' }}>
          <div style={{ fontSize:'2.5rem', marginBottom:'1rem' }}>⏳</div>
          <h1 style={{ fontSize:'1.5rem', fontWeight:800, marginBottom:'.5rem' }}>Application under review</h1>
          <p style={{ color:'var(--text2)', maxWidth:420, margin:'0 auto' }}>
            We're reviewing your submission. You'll get access here the moment it's approved.
          </p>
        </div>
      </>
    );
  }

  // --- Approved: the real dashboard ---
  return (
    <>
      <Head><title>Referrals | SnipeXTrade</title></Head>

      <div style={{ textAlign:'center', marginBottom:'1.5rem' }}>
        <h1 style={{ fontSize:'1.9rem', fontWeight:800, marginBottom:'.5rem' }}>Your Referral Dashboard</h1>
        <p style={{ color:'var(--text2)', maxWidth:520, margin:'0 auto' }}>
          You earn <strong style={{ color:'var(--accent)' }}>{pct}%</strong> of what SnipeXTrade actually earns from people you refer — real revenue share, calculated daily.
        </p>
      </div>

      <div className="card" style={{ maxWidth:560, margin:'0 auto 1rem', textAlign:'center', background:'var(--accent-bg)', border:'1px solid var(--border-strong)' }}>
        <div style={{ fontSize:'.8rem', color:'var(--text2)', marginBottom:'.3rem' }}>For example</div>
        <div style={{ fontSize:'1.05rem', fontWeight:700 }}>
          On <span className="mono">$10,000</span> of real revenue your community generates, you'd earn <span className="mono" style={{ color:'var(--accent)' }}>${(10000 * pct / 100).toLocaleString()}</span>
        </div>
      </div>

      <div className="card" style={{ maxWidth:560, margin:'0 auto 1.5rem' }}>
        <div className="input-label">Your referral link</div>
        <div style={{ display:'flex', gap:'.5rem' }}>
          <div className="mono" style={{ flex:1, background:'var(--surface)', border:'1px solid var(--border)', borderRadius:8, padding:'.7rem .9rem', fontSize:'.82rem', wordBreak:'break-all' }}>
            {link}
          </div>
          <button className="btn btn-primary" style={{ flexShrink:0 }} onClick={copy}>{copied ? 'Copied ✓' : 'Copy'}</button>
        </div>
      </div>

      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(150px, 1fr))', gap:'1rem', maxWidth:720, margin:'0 auto 2rem' }}>
        <div className="card">
          <div className="stat-label">Total Earned</div>
          <div className="stat-value" style={{ color:'var(--accent)' }}>${(info?.referralEarningsTotal || 0).toFixed(2)}</div>
        </div>
        <div className="card">
          <div className="stat-label">People Referred</div>
          <div className="stat-value">{info?.referredCount || 0}</div>
        </div>
        <div className="card">
          <div className="stat-label">Your Share</div>
          <div className="stat-value">{pct}%</div>
        </div>
      </div>

      <div style={{ maxWidth:720, margin:'0 auto 1.5rem' }}>
        <div style={{ fontWeight:700, marginBottom:'.75rem', fontSize:'.9rem' }}>People You've Referred</div>
        <div className="card" style={{ padding:0 }}>
          {!info?.referredUsers?.length ? (
            <div className="empty-state">Nobody yet — share your link above.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Email</th><th>Joined</th></tr></thead>
                <tbody>
                  {info.referredUsers.map((u, i) => (
                    <tr key={i}>
                      <td>{u.email}</td>
                      <td className="muted" style={{ fontSize:'.78rem' }}>{new Date(u.joinedAt).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div style={{ maxWidth:720, margin:'0 auto' }}>
        <div style={{ fontWeight:700, marginBottom:'.75rem', fontSize:'.9rem' }}>Recent Payouts</div>
        <div className="card" style={{ padding:0 }}>
          {!info?.recentEarnings?.length ? (
            <div className="empty-state">Payouts run daily, based on real activity from people you've referred.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Date</th><th>Amount</th></tr></thead>
                <tbody>
                  {info.recentEarnings.map((e, i) => (
                    <tr key={i}>
                      <td className="muted" style={{ fontSize:'.78rem' }}>{new Date(e.creditedAt).toLocaleDateString()}</td>
                      <td className="mono" style={{ color:'var(--accent)', fontWeight:700 }}>+${e.amountUsdt.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
