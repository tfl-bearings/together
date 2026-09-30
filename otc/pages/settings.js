import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function Settings({ walletAddress, walletConnected, onConnect }) {
  const [userData, setUserData] = useState(null);
  const [allowlist, setAllowlist] = useState([]);
  const [newAddr, setNewAddr] = useState('');
  const [allowMsg, setAllowMsg] = useState('');
  const [allowBusy, setAllowBusy] = useState(false);

  useEffect(() => {
    if (!walletAddress) return;
    fetch(`/api/dashboard?wallet=${walletAddress}`).then(r => r.json()).then(d => setUserData(d)).catch(() => {});
    fetch('/api/withdraw-allowlist').then(r => r.json()).then(d => setAllowlist(d.allowlist || [])).catch(() => {});
  }, [walletAddress]);

  const updateAllowlist = async (action, address) => {
    setAllowBusy(true);
    setAllowMsg('');
    try {
      const res = await fetch('/api/withdraw-allowlist', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, address }),
      });
      const d = await res.json();
      if (d.success) { setAllowlist(d.allowlist || []); if (action === 'add') setNewAddr(''); }
      else setAllowMsg(d.error || 'Could not update the allow-list.');
    } catch { setAllowMsg('Could not update the allow-list.'); }
    setAllowBusy(false);
    setTimeout(() => setAllowMsg(''), 4000);
  };

  if (!walletConnected) {
    return (
      <div style={{ display:'flex', alignItems:'center', justifyContent:'center', minHeight:'60vh' }}>
        <div style={{ textAlign:'center' }}>
          <div style={{ fontSize:'3rem', marginBottom:'1rem' }}>⚙️</div>
          <div style={{ fontWeight:600, marginBottom:'1rem' }}>Sign up to access settings</div>
          <button className="btn btn-primary" onClick={onConnect}>Sign Up</button>
        </div>
      </div>
    );
  }

  const kycStatus = userData?.kycStatus || 'none';
  const kycColors = { none: '#ffaa00', pending: '#00d4ff', approved: '#00ffaa', rejected: '#ff5050' };
  const kycLabels = { none: 'Not Started', pending: 'Under Review', approved: 'Verified ✓', rejected: 'Rejected' };

  return (
    <>
      <Head><title>Settings | SnipeXTrade</title></Head>
      <div className="page-title" style={{ marginBottom:'1.5rem' }}>Settings</div>

      <div style={{ maxWidth:600, display:'flex', flexDirection:'column', gap:'1.25rem' }}>

        {/* Wallet info */}
        <div className="card">
          <div style={{ fontWeight:700, fontSize:'1rem', marginBottom:'1rem' }}>Account</div>
          <div style={{ marginBottom:'.75rem' }}>
            <div className="input-label">Connected Wallet</div>
            <div style={{ fontFamily:'monospace', fontSize:'.82rem', color:'rgba(255,255,255,0.7)', background:'rgba(255,255,255,0.03)', borderRadius:8, padding:'.6rem .85rem', wordBreak:'break-all' }}>
              {walletAddress}
            </div>
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'1rem' }}>
            <div>
              <div className="input-label">Balance</div>
              <div style={{ fontWeight:700, color:'#00ffaa', fontSize:'1.1rem' }}>${(userData?.balance||0).toFixed(2)} USDT</div>
            </div>
            <div>
              <div className="input-label">Account Status</div>
              <span className={`badge ${userData?.frozen ? 'badge-red' : 'badge-green'}`}>
                {userData?.frozen ? 'Frozen' : 'Active'}
              </span>
            </div>
          </div>
        </div>

        {/* KYC */}
        <div className="card">
          <div style={{ fontWeight:700, fontSize:'1rem', marginBottom:'.25rem' }}>KYC Verification</div>
          <div style={{ fontSize:'.8rem', color:'rgba(255,255,255,0.4)', marginBottom:'1rem' }}>Required for withdrawals above $10,000</div>

          <div style={{ display:'flex', alignItems:'center', gap:'.75rem', marginBottom:'1rem' }}>
            <div style={{ width:10, height:10, borderRadius:'50%', background: kycColors[kycStatus] || '#ffaa00' }} />
            <span style={{ fontWeight:600, color: kycColors[kycStatus] }}>{kycLabels[kycStatus] || 'Unknown'}</span>
          </div>

          {kycStatus === 'none' && (
            <div style={{ background:'rgba(255,170,0,0.05)', border:'1px solid rgba(255,170,0,0.15)', borderRadius:8, padding:'1rem', fontSize:'.82rem', color:'rgba(255,255,255,0.6)', lineHeight:'1.6' }}>
              To complete KYC, please contact support at <strong style={{ color:'#fff' }}>support@snipextrade.com</strong> with your wallet address and a government-issued ID. We'll verify and update your status within 24 hours.
            </div>
          )}
          {kycStatus === 'approved' && (
            <div style={{ background:'rgba(0,255,170,0.05)', border:'1px solid rgba(0,255,170,0.15)', borderRadius:8, padding:'.75rem 1rem', fontSize:'.82rem', color:'#00ffaa' }}>
              ✓ Your identity has been verified. No withdrawal limits apply.
            </div>
          )}
          {kycStatus === 'rejected' && (
            <div style={{ background:'rgba(255,80,80,0.05)', border:'1px solid rgba(255,80,80,0.2)', borderRadius:8, padding:'.75rem 1rem', fontSize:'.82rem', color:'#ff5050' }}>
              ✕ KYC rejected. Please contact support to resubmit your documents.
            </div>
          )}
        </div>

        {/* Withdrawal allow-list */}
        <div className="card">
          <div style={{ fontWeight:700, fontSize:'1rem', marginBottom:'.25rem' }}>Withdrawal Allow-list</div>
          <div style={{ fontSize:'.8rem', color:'rgba(255,255,255,0.4)', marginBottom:'1rem', lineHeight:1.6 }}>
            Optional extra protection. When this list has at least one address, withdrawals can only be sent to an address on it — so even if your account is compromised, funds can't be sent elsewhere. Leave it empty to allow any address.
          </div>

          {allowMsg && (
            <div style={{ background:'rgba(255,80,80,0.06)', border:'1px solid rgba(255,80,80,0.2)', borderRadius:8, padding:'.6rem .85rem', marginBottom:'.85rem', fontSize:'.8rem', color:'#ff5050' }}>{allowMsg}</div>
          )}

          <div style={{ display:'flex', gap:'.5rem', marginBottom:'1rem' }}>
            <input className="input" placeholder="0x… BEP-20 address" value={newAddr} onChange={e => setNewAddr(e.target.value)} style={{ flex:1, fontFamily:'monospace', fontSize:'.8rem' }} />
            <button className="btn btn-primary" disabled={allowBusy || !newAddr.trim()} onClick={() => updateAllowlist('add', newAddr.trim())}>
              {allowBusy ? '...' : 'Add'}
            </button>
          </div>

          {allowlist.length === 0 ? (
            <div style={{ fontSize:'.8rem', color:'rgba(255,255,255,0.35)' }}>No addresses yet — withdrawals to any valid address are allowed.</div>
          ) : (
            <div style={{ display:'flex', flexDirection:'column', gap:'.4rem' }}>
              {allowlist.map((addr, i) => (
                <div key={i} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'.5rem', background:'rgba(255,255,255,0.03)', borderRadius:8, padding:'.5rem .75rem' }}>
                  <span style={{ fontFamily:'monospace', fontSize:'.78rem', color:'rgba(255,255,255,0.7)', wordBreak:'break-all' }}>{addr}</span>
                  <button className="btn btn-secondary" disabled={allowBusy} onClick={() => updateAllowlist('remove', addr)} style={{ flexShrink:0 }}>Remove</button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Legal */}
        <div className="card">
          <div style={{ fontWeight:700, fontSize:'1rem', marginBottom:'1rem' }}>Legal</div>
          <div style={{ display:'flex', flexDirection:'column', gap:'.5rem' }}>
            {[
              { label:'Terms of Service', href:'/terms' },
              { label:'Privacy Policy', href:'/privacy' },
              { label:'Risk Disclaimer', href:'/risk-disclaimer' },
              { label:'Refund Policy', href:'/refund-policy' },
            ].map((l, i) => (
              <a key={i} href={l.href} style={{ color:'rgba(255,255,255,0.6)', fontSize:'.85rem', display:'flex', alignItems:'center', justifyContent:'space-between', padding:'.4rem 0', borderBottom:'1px solid rgba(255,255,255,0.04)' }}>
                {l.label} <span style={{ color:'rgba(255,255,255,0.25)' }}>→</span>
              </a>
            ))}
          </div>
        </div>

        {/* Support */}
        <div className="card">
          <div style={{ fontWeight:700, fontSize:'1rem', marginBottom:'.5rem' }}>Need Help?</div>
          <div style={{ fontSize:'.82rem', color:'rgba(255,255,255,0.4)', marginBottom:'1rem' }}>Our support team is available 24/7</div>
          <a href="/support" className="btn btn-secondary" style={{ display:'inline-flex' }}>💬 Contact Support</a>
        </div>
      </div>
    </>
  );
}
