import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function Security() {
  const [enabled, setEnabled] = useState(null);
  const [setupData, setSetupData] = useState(null); // { secret, qrDataUrl }
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const fetchStatus = async () => {
    const res = await fetch('/api/2fa');
    const d = await res.json();
    setEnabled(d.enabled);
  };

  useEffect(() => { fetchStatus(); }, []);

  const startSetup = async () => {
    setBusy(true); setMsg('');
    const res = await fetch('/api/2fa', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ action: 'start_setup' }) });
    const d = await res.json();
    if (res.ok) setSetupData(d);
    else setMsg(`Error: ${d.error}`);
    setBusy(false);
  };

  const confirmSetup = async () => {
    setBusy(true); setMsg('');
    const res = await fetch('/api/2fa', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ action: 'confirm_setup', code }) });
    const d = await res.json();
    if (d.success) { setMsg('✓ 2FA enabled.'); setEnabled(true); setSetupData(null); setCode(''); }
    else setMsg(`Error: ${d.error}`);
    setBusy(false);
  };

  const disable = async () => {
    const enteredCode = prompt('Enter your current 6-digit code to confirm disabling 2FA:');
    if (!enteredCode) return;
    setBusy(true); setMsg('');
    const res = await fetch('/api/2fa', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ action: 'disable', code: enteredCode }) });
    const d = await res.json();
    if (d.success) { setMsg('2FA disabled.'); setEnabled(false); }
    else setMsg(`Error: ${d.error}`);
    setBusy(false);
  };

  return (
    <>
      <Head><title>Security | Bitget FX Markets Admin</title></Head>
      <div className="page-title">Security</div>
      <p style={{ color:'rgba(255,255,255,0.45)', fontSize:'.85rem', marginBottom:'1.5rem', maxWidth:600 }}>
        Two-factor authentication for your admin login. Once enabled, signing in requires your password AND a 6-digit code from an authenticator app (Google Authenticator, Authy, 1Password, etc.) — a leaked password alone won't be enough.
      </p>

      {msg && <div style={{ background: msg.startsWith('Error')?'rgba(255,80,80,0.06)':'rgba(0,212,170,0.06)', border:`1px solid ${msg.startsWith('Error')?'rgba(255,80,80,0.2)':'rgba(0,212,170,0.2)'}`, borderRadius:8, padding:'.65rem 1rem', marginBottom:'1rem', fontSize:'.82rem', color: msg.startsWith('Error')?'#ff5050':'#00D4AA' }}>{msg}</div>}

      <div className="card" style={{ maxWidth: 480 }}>
        {enabled === null ? (
          <div className="empty-state">Loading...</div>
        ) : enabled ? (
          <>
            <div style={{ color:'#00D4AA', fontWeight:600, marginBottom:'1rem' }}>✓ Two-factor authentication is ON</div>
            <button className="btn btn-danger" disabled={busy} onClick={disable}>Disable 2FA</button>
          </>
        ) : setupData ? (
          <>
            <div style={{ fontWeight:600, marginBottom:'.75rem' }}>Scan this with your authenticator app</div>
            <img src={setupData.qrDataUrl} alt="2FA QR code" style={{ width:200, height:200, background:'#fff', padding:8, borderRadius:8, display:'block', marginBottom:'1rem' }} />
            <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.4)', marginBottom:'1rem' }}>
              Can't scan? Enter this manually: <span style={{ fontFamily:'monospace', color:'#fff' }}>{setupData.secret}</span>
            </div>
            <div style={{ marginBottom:'1rem' }}>
              <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.4)', marginBottom:'.3rem', fontWeight:600 }}>Enter the 6-digit code to confirm</div>
              <input className="input" value={code} onChange={e => setCode(e.target.value)} placeholder="123456" maxLength={6} />
            </div>
            <button className="btn btn-primary" disabled={busy || code.length !== 6} onClick={confirmSetup}>Confirm & Enable</button>
          </>
        ) : (
          <>
            <div style={{ color:'#ffaa00', fontWeight:600, marginBottom:'1rem' }}>2FA is OFF — recommended for any account that can freeze users, close trades, or approve withdrawals.</div>
            <button className="btn btn-primary" disabled={busy} onClick={startSetup}>Set Up 2FA</button>
          </>
        )}
      </div>
    </>
  );
}
