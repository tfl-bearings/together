import { useState, useEffect } from 'react';
import Head from 'next/head';
import Icon from '../components/Icon';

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
    setAllowBusy(true); setAllowMsg('');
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
      <div className="gate">
        <div className="empty-state">
          <div className="empty-icon"><Icon name="sliders" size={22} /></div>
          <div className="empty-title">Sign up to access settings</div>
          Manage your account, verification and withdrawal security
          <div><button className="btn btn-primary" onClick={onConnect}>Sign Up</button></div>
        </div>
      </div>
    );
  }

  const kycStatus = userData?.kycStatus || 'none';
  const kycBadge = { none: 'badge-yellow', pending: 'badge-blue', approved: 'badge-green', rejected: 'badge-red' };
  const kycLabels = { none: 'Not started', pending: 'Under review', approved: 'Verified', rejected: 'Rejected' };

  return (
    <>
      <Head><title>Settings | Bitway FX Markets</title></Head>
      <div className="page-head">
        <div>
          <h1 className="page-title">Settings</h1>
          <div className="page-sub">Account, verification and security</div>
        </div>
      </div>

      <div style={{ maxWidth:640, display:'flex', flexDirection:'column', gap:'1rem' }}>

        {/* Wallet info */}
        <div className="card">
          <div className="section-title" style={{ marginBottom:'1rem' }}>Account</div>
          <div style={{ marginBottom:'1rem' }}>
            <div className="input-label">Connected wallet</div>
            <div className="code-box">{walletAddress}</div>
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(200px, 1fr))', gap:'1rem' }}>
            <div>
              <div className="input-label">Balance</div>
              <div className="num" style={{ fontWeight:600, fontSize:'1.15rem', letterSpacing:'-.02em' }}>${(userData?.balance||0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span style={{ color:'var(--text3)', fontSize:'.8rem', fontWeight:500 }}>USDT</span></div>
            </div>
            <div>
              <div className="input-label">Account status</div>
              <span className={`badge ${userData?.frozen ? 'badge-red' : 'badge-green'}`}>
                {userData?.frozen ? 'Frozen' : 'Active'}
              </span>
            </div>
          </div>
        </div>

        {/* KYC */}
        <div className="card">
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'1rem', marginBottom:'.25rem' }}>
            <div className="section-title">KYC verification</div>
            <span className={`badge ${kycBadge[kycStatus] || 'badge-yellow'}`}>{kycLabels[kycStatus] || 'Unknown'}</span>
          </div>
          <div style={{ fontSize:'.8125rem', color:'var(--text2)', marginBottom:'1rem' }}>Required for withdrawals above $10,000</div>

          {kycStatus === 'none' && (
            <div className="alert alert-warning" style={{ marginBottom:0 }}>
              <Icon name="shield" size={17} />
              <div className="alert-body" style={{ color:'var(--text2)' }}>
                To complete KYC, please contact support at <strong style={{ color:'var(--text)' }}>support@bitwayfxmarkets.com</strong> with your wallet address and a government-issued ID. We'll verify and update your status within 24 hours.
              </div>
            </div>
          )}
          {kycStatus === 'approved' && (
            <div className="alert alert-success" style={{ marginBottom:0 }}>
              <Icon name="check" size={17} />
              <div className="alert-body">Your identity has been verified. No withdrawal limits apply.</div>
            </div>
          )}
          {kycStatus === 'rejected' && (
            <div className="alert alert-danger" style={{ marginBottom:0 }}>
              <Icon name="xcircle" size={17} />
              <div className="alert-body">KYC rejected. Please contact support to resubmit your documents.</div>
            </div>
          )}
        </div>

        {/* Withdrawal allow-list */}
        <div className="card">
          <div className="section-title" style={{ marginBottom:'.25rem' }}>Withdrawal allow-list</div>
          <div style={{ fontSize:'.8125rem', color:'var(--text2)', marginBottom:'1rem', lineHeight:1.6 }}>
            Optional extra protection. When this list has at least one address, withdrawals can only be sent to an address on it — so even if your account is compromised, funds can't be sent elsewhere. Leave it empty to allow any address.
          </div>
          {allowMsg && (
            <div className="alert alert-danger" role="alert"><Icon name="alert" size={16} /><div className="alert-body">{allowMsg}</div></div>
          )}
          <div style={{ display:'flex', gap:'.5rem', marginBottom:'1rem' }}>
            <input className="input mono" placeholder="0x… BEP-20 address" aria-label="Address to allow" value={newAddr} onChange={e => setNewAddr(e.target.value)} style={{ flex:1, fontSize:'.8125rem' }} />
            <button className="btn btn-primary" disabled={allowBusy || !newAddr.trim()} onClick={() => updateAllowlist('add', newAddr.trim())}>
              {allowBusy ? '...' : <><Icon name="plus" size={15} /> Add</>}
            </button>
          </div>
          {allowlist.length === 0 ? (
            <div style={{ fontSize:'.8125rem', color:'var(--text3)' }}>No addresses yet — withdrawals to any valid address are allowed.</div>
          ) : (
            <div style={{ display:'flex', flexDirection:'column', gap:'.4rem' }}>
              {allowlist.map((addr, i) => (
                <div key={i} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'.5rem', background:'var(--surface)', border:'1px solid var(--border)', borderRadius:10, padding:'.45rem .5rem .45rem .8rem' }}>
                  <span className="mono" style={{ fontSize:'.78rem', color:'var(--text)', wordBreak:'break-all' }}>{addr}</span>
                  <button className="btn btn-secondary btn-sm" disabled={allowBusy} onClick={() => updateAllowlist('remove', addr)} style={{ flexShrink:0 }}>Remove</button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Legal */}
        <div className="card" style={{ padding:'1.25rem 1.25rem .6rem' }}>
          <div className="section-title" style={{ marginBottom:'.5rem' }}>Legal</div>
          <div style={{ display:'flex', flexDirection:'column' }}>
            {[
              { label:'Terms of Service', href:'/terms' },
              { label:'Privacy Policy', href:'/privacy' },
              { label:'Risk Disclaimer', href:'/risk-disclaimer' },
              { label:'Refund Policy', href:'/refund-policy' },
            ].map((l, i, all) => (
              <a key={l.href} href={l.href} style={{ color:'var(--text2)', fontSize:'.875rem', display:'flex', alignItems:'center', justifyContent:'space-between', padding:'.65rem 0', borderBottom: i < all.length - 1 ? '1px solid var(--border)' : 'none' }}>
                {l.label} <Icon name="arrow" size={15} style={{ color:'var(--text3)' }} />
              </a>
            ))}
          </div>
        </div>

        {/* Support */}
        <div className="card" style={{ display:'flex', alignItems:'center', gap:'1rem', flexWrap:'wrap' }}>
          <div className="icon-tile"><Icon name="chat" size={19} /></div>
          <div style={{ flex:'1 1 200px' }}>
            <div className="section-title">Need help?</div>
            <div style={{ fontSize:'.8125rem', color:'var(--text2)' }}>Our support team is available 24/7</div>
          </div>
          <a href="/support" className="btn btn-secondary">Contact Support</a>
        </div>
      </div>
    </>
  );
}
