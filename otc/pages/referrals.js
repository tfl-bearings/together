import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function ReferralsPage({ walletAddress, walletConnected }) {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!walletConnected) { setLoading(false); return; }
    fetch(`/api/referrals?wallet=${walletAddress}`).then(r => r.json()).then(d => { setInfo(d); setLoading(false); });
  }, [walletAddress, walletConnected]);

  const link = info?.referralCode && typeof window !== 'undefined'
    ? `${window.location.origin}/?ref=${info.referralCode}` : '';

  const copy = () => {
    navigator.clipboard?.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!walletConnected) {
    return <div style={{ textAlign:'center', padding:'3rem 1rem', color:'var(--text2)' }}>Sign up to get your referral link.</div>;
  }
  if (loading) return <div className="empty-state">Loading...</div>;

  return (
    <>
      <Head><title>Referrals | SnipeXTrade</title></Head>

      <div style={{ textAlign:'center', marginBottom:'2rem' }}>
        <h1 style={{ fontSize:'1.9rem', fontWeight:800, marginBottom:'.5rem' }}>Earn by referring traders</h1>
        <p style={{ color:'var(--text2)', maxWidth:520, margin:'0 auto' }}>
          Share your link. When people you refer trade, pay fees, or subscribe to AlgoBot, you earn <strong style={{ color:'var(--accent)' }}>{info?.commissionPercent}%</strong> of what SnipeXTrade actually earns from their activity — not a fixed rate, a real share of real revenue.
        </p>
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

      <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:'1rem', maxWidth:720, margin:'0 auto 2rem' }}>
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
          <div className="stat-value">{info?.commissionPercent}%</div>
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
